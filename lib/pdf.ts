// A small, dependency-free PDF writer for the trip plan (Dec 16, 2026).
//
// PDF 1.4, A4, the built-in Helvetica / Helvetica-Bold fonts with
// WinAnsiEncoding (no font files to embed), word-wrapped text, page
// breaks, and clickable links (/Link annotations with /URI actions) so
// every "Book it" partner link works straight from the PDF.
//
// Text outside WinAnsi (cp1252) is transliterated: accents are kept
// where cp1252 has them (São, Café), other marks are stripped, common
// symbols are mapped (→ to ->, ≈ to ~), and anything left (emoji, non-
// Latin scripts) is dropped rather than printed as garbage.

const PAGE_W = 595.28; // A4 in points
const PAGE_H = 841.89;
const MARGIN = 50;
const CONTENT_W = PAGE_W - MARGIN * 2;

// Helvetica advance widths (1/1000 em) for ASCII 32–126, from the
// standard Adobe AFM metrics. Bold is wrapped with a 7 % allowance.
const HELV: number[] = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278,
  584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
  667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
  278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

const CP1252: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c,
  'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b,
  'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};
const SYMBOLS: Record<string, string> = { '→': '->', '←': '<-', '↗': '', '≈': '~', '★': '*', '✓': 'v', '·': '·', '×': 'x', '−': '-', ' ': ' ' };

/** Text → WinAnsi code points (numbers 32–255); unmappable chars dropped. */
export function toWinAnsi(text: string): number[] {
  const out: number[] = [];
  for (const raw of text.replace(/\s+/g, ' ')) {
    const ch = SYMBOLS[raw] ?? raw;
    for (const c of ch) {
      const code = c.codePointAt(0) as number;
      if (code >= 32 && code <= 126) out.push(code);
      else if (code >= 160 && code <= 255) out.push(code);
      else if (CP1252[c] !== undefined) out.push(CP1252[c]);
      else {
        const base = c.normalize('NFD').replace(/[̀-ͯ]/g, '');
        const b = base.codePointAt(0) ?? 0;
        if (base.length === 1 && b >= 32 && b <= 126) out.push(b);
      }
    }
  }
  return out;
}

function width(codes: number[], size: number, bold: boolean): number {
  let w = 0;
  for (const c of codes) w += c >= 32 && c <= 126 ? HELV[c - 32] : 556;
  return (w / 1000) * size * (bold ? 1.07 : 1);
}

function pdfString(codes: number[]): string {
  let s = '(';
  for (const c of codes) {
    if (c === 0x28 || c === 0x29 || c === 0x5c) s += '\\' + String.fromCharCode(c);
    else if (c < 32 || c > 126) s += '\\' + c.toString(8).padStart(3, '0');
    else s += String.fromCharCode(c);
  }
  return s + ')';
}

type Style = { size?: number; bold?: boolean; color?: [number, number, number]; indent?: number; gapAfter?: number };
type LinkAnnot = { x1: number; y1: number; x2: number; y2: number; url: string };
type Page = { ops: string[]; links: LinkAnnot[]; images: number[] };
type Img = { width: number; height: number; components: 1 | 3; data: Uint8Array };

/**
 * A baseline or progressive JPEG's size and colour channels, read from its
 * SOF marker — or null (not a JPEG, CMYK, or damaged). Embedded as-is
 * with /DCTDecode, so no image library is needed.
 */
export function jpegInfo(b: Uint8Array): { width: number; height: number; components: 1 | 3 } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const height = (b[i + 5] << 8) | b[i + 6];
      const width = (b[i + 7] << 8) | b[i + 8];
      const c = b[i + 9];
      if (!width || !height || (c !== 1 && c !== 3)) return null;
      return { width, height, components: c as 1 | 3 };
    }
    i += 2 + len;
  }
  return null;
}

export class PdfDoc {
  private pages: Page[] = [];
  private imgs: Img[] = [];
  private y = 0;
  private footer: string;

  constructor(footer = '') {
    this.footer = footer;
    this.newPage();
  }

  private get page(): Page {
    return this.pages[this.pages.length - 1];
  }

  private newPage() {
    this.pages.push({ ops: [], links: [], images: [] });
    this.y = PAGE_H - MARGIN;
  }

  private ensure(h: number) {
    if (this.y - h < MARGIN + 18) this.newPage();
  }

  private wrap(codes: number[], size: number, bold: boolean, maxW: number): number[][] {
    const lines: number[][] = [];
    let line: number[] = [];
    let word: number[] = [];
    const flush = () => {
      const candidate = line.length ? [...line, 32, ...word] : word;
      if (width(candidate, size, bold) <= maxW || !line.length) line = candidate;
      else {
        lines.push(line);
        line = word;
      }
      word = [];
    };
    for (const c of codes) {
      if (c === 32) flush();
      else word.push(c);
    }
    if (word.length) flush();
    if (line.length) lines.push(line);
    return lines;
  }

  /** A paragraph; returns nothing. Empty text is skipped. */
  text(text: string, style: Style = {}) {
    const size = style.size ?? 10.5;
    const bold = style.bold ?? false;
    const indent = style.indent ?? 0;
    const [r, g, b] = style.color ?? [0.11, 0.14, 0.17];
    const codes = toWinAnsi(text.trim());
    if (!codes.length) return;
    const lead = size * 1.32;
    for (const line of this.wrap(codes, size, bold, CONTENT_W - indent)) {
      this.ensure(lead);
      this.y -= lead;
      this.page.ops.push(`${r} ${g} ${b} rg BT /${bold ? 'F2' : 'F1'} ${size} Tf ${(MARGIN + indent).toFixed(2)} ${this.y.toFixed(2)} Td ${pdfString(line)} Tj ET`);
    }
    this.y -= style.gapAfter ?? 2;
  }

  /** A clickable link line (blue, underlined). */
  link(label: string, url: string, style: Style = {}) {
    if (!/^https:\/\//.test(url)) return this.text(label, style);
    const size = style.size ?? 10.5;
    const indent = style.indent ?? 0;
    const codes = toWinAnsi(label.trim());
    const lead = size * 1.4;
    for (const line of this.wrap(codes, size, true, CONTENT_W - indent)) {
      this.ensure(lead);
      this.y -= lead;
      const x = MARGIN + indent;
      const w = width(line, size, true);
      this.page.ops.push(`0.05 0.36 0.8 rg BT /F2 ${size} Tf ${x.toFixed(2)} ${this.y.toFixed(2)} Td ${pdfString(line)} Tj ET`);
      this.page.ops.push(`0.05 0.36 0.8 RG 0.6 w ${x.toFixed(2)} ${(this.y - 1.6).toFixed(2)} m ${(x + w).toFixed(2)} ${(this.y - 1.6).toFixed(2)} l S`);
      this.page.links.push({ x1: x, y1: this.y - 3, x2: x + w, y2: this.y + size, url });
    }
    this.y -= style.gapAfter ?? 2;
  }

  /** A JPEG photo, full content width at most; false if it isn't a usable JPEG. */
  image(data: Uint8Array, opts: { maxWidth?: number; maxHeight?: number } = {}): boolean {
    const info = jpegInfo(data);
    if (!info) return false;
    const maxW = Math.min(opts.maxWidth ?? CONTENT_W, CONTENT_W);
    const maxH = opts.maxHeight ?? 220;
    const scale = Math.min(maxW / info.width, maxH / info.height);
    const w = info.width * scale;
    const h = info.height * scale;
    this.ensure(h + 8);
    this.y -= h;
    this.imgs.push({ ...info, data });
    const n = this.imgs.length - 1;
    this.page.images.push(n);
    this.page.ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${MARGIN} ${this.y.toFixed(2)} cm /Im${n} Do Q`);
    this.y -= 4;
    return true;
  }

  /**
   * A drawn map (Dec 21, 2026): the stops in order joined by the route, and
   * each planned place as a small dot coloured by day. Positions come from
   * the plan's own coordinates (equirectangular, so close to true over a
   * country). No map tiles: nothing is fetched, nothing needs a licence.
   */
  routeMap(stops: { label: string; lat: number; lng: number }[], places: { lat: number; lng: number; day: number }[] = [], height = 210) {
    const pts = [...stops, ...places];
    if (!pts.length) return;
    const midLat = (Math.min(...pts.map((p) => p.lat)) + Math.max(...pts.map((p) => p.lat))) / 2;
    const k = Math.cos((midLat * Math.PI) / 180) || 1;
    const xs = pts.map((p) => p.lng * k);
    const ys = pts.map((p) => p.lat);
    let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const span = Math.max(x1 - x0, y1 - y0, 0.02);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    x0 = cx - span / 2; x1 = cx + span / 2; y0 = cy - span / 2; y1 = cy + span / 2;
    const w = CONTENT_W;
    const h = height;
    this.ensure(h + 10);
    this.y -= h;
    const top = this.y;
    const pad = 22;
    const scale = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (y1 - y0));
    const px = (lng: number) => MARGIN + w / 2 + (lng * k - cx) * scale;
    const py = (lat: number) => top + h / 2 + (lat - cy) * scale;
    const ops = this.page.ops;
    ops.push(`0.95 0.96 0.97 rg ${MARGIN} ${top.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    ops.push(`0.85 0.87 0.9 RG 0.6 w ${MARGIN} ${top.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
    const dot = (x: number, y: number, r: number) => {
      const c = r * 0.5523;
      return `${(x + r).toFixed(2)} ${y.toFixed(2)} m ${(x + r).toFixed(2)} ${(y + c).toFixed(2)} ${(x + c).toFixed(2)} ${(y + r).toFixed(2)} ${x.toFixed(2)} ${(y + r).toFixed(2)} c ${(x - c).toFixed(2)} ${(y + r).toFixed(2)} ${(x - r).toFixed(2)} ${(y + c).toFixed(2)} ${(x - r).toFixed(2)} ${y.toFixed(2)} c ${(x - r).toFixed(2)} ${(y - c).toFixed(2)} ${(x - c).toFixed(2)} ${(y - r).toFixed(2)} ${x.toFixed(2)} ${(y - r).toFixed(2)} c ${(x + c).toFixed(2)} ${(y - r).toFixed(2)} ${(x + r).toFixed(2)} ${(y - c).toFixed(2)} ${(x + r).toFixed(2)} ${y.toFixed(2)} c`;
    };
    const DAY: [number, number, number][] = [[0.76, 0.25, 0.05], [0.05, 0.4, 0.75], [0.1, 0.55, 0.3], [0.55, 0.2, 0.6], [0.8, 0.55, 0.05], [0.15, 0.55, 0.6], [0.6, 0.35, 0.2]];
    for (const p of places) {
      const [r, g, b] = DAY[(p.day - 1) % DAY.length];
      ops.push(`${r} ${g} ${b} rg ${dot(px(p.lng), py(p.lat), 2.6)} f`);
      const tag = toWinAnsi(`Day ${p.day}`);
      ops.push(`${r} ${g} ${b} rg BT /F1 6.5 Tf ${(px(p.lng) + 4).toFixed(2)} ${(py(p.lat) - 2.2).toFixed(2)} Td ${pdfString(tag)} Tj ET`);
    }
    if (stops.length > 1) {
      ops.push(`0.76 0.25 0.05 RG 1.6 w ${stops.map((p, i) => `${px(p.lng).toFixed(2)} ${py(p.lat).toFixed(2)} ${i ? 'l' : 'm'}`).join(' ')} S`);
    }
    stops.forEach((p, i) => {
      const x = px(p.lng);
      const y = py(p.lat);
      ops.push(`1 1 1 rg 0.76 0.25 0.05 RG 1.4 w ${dot(x, y, 6)} B`);
      const n = toWinAnsi(String(i + 1));
      ops.push(`0.76 0.25 0.05 rg BT /F2 7 Tf ${(x - width(n, 7, true) / 2).toFixed(2)} ${(y - 2.4).toFixed(2)} Td ${pdfString(n)} Tj ET`);
      const label = toWinAnsi(p.label);
      const lw = width(label, 9, true);
      const lx = Math.min(Math.max(x + 9, MARGIN + 4), MARGIN + w - lw - 4);
      ops.push(`0.11 0.14 0.17 rg BT /F2 9 Tf ${lx.toFixed(2)} ${(y + 4).toFixed(2)} Td ${pdfString(label)} Tj ET`);
    });
    this.y -= 6;
  }

  /**
   * A shaded callout (verdict, warnings): a coloured panel behind its lines.
   * Lines wrap; the panel grows to fit and stays on one page.
   */
  box(lines: { text: string; bold?: boolean; size?: number }[], fill: [number, number, number] = [0.95, 0.96, 0.97], accent: [number, number, number] = [0.76, 0.25, 0.05]) {
    const pad = 9;
    const rows = lines.flatMap((l) => {
      const size = l.size ?? 10.5;
      return this.wrap(toWinAnsi(l.text.trim()), size, Boolean(l.bold), CONTENT_W - pad * 2 - 4).map((codes) => ({ codes, size, bold: Boolean(l.bold) }));
    });
    if (!rows.length) return;
    const h = rows.reduce((n, r) => n + r.size * 1.32, 0) + pad * 2;
    this.ensure(h + 6);
    const top = this.y;
    const bottom = top - h;
    this.page.ops.push(`${fill.join(' ')} rg ${MARGIN} ${bottom.toFixed(2)} ${CONTENT_W.toFixed(2)} ${h.toFixed(2)} re f`);
    this.page.ops.push(`${accent.join(' ')} rg ${MARGIN} ${bottom.toFixed(2)} 3 ${h.toFixed(2)} re f`);
    this.y -= pad;
    for (const r of rows) {
      this.y -= r.size * 1.32;
      this.page.ops.push(`0.11 0.14 0.17 rg BT /${r.bold ? 'F2' : 'F1'} ${r.size} Tf ${(MARGIN + pad + 4).toFixed(2)} ${(this.y + r.size * 0.3).toFixed(2)} Td ${pdfString(r.codes)} Tj ET`);
    }
    this.y = bottom - 6;
  }

  /**
   * One table row: cells at fixed widths (points), each cut to fit with an
   * ellipsis. header draws it bold over a light band; a rule follows.
   */
  row(cells: { text: string; width: number; bold?: boolean; color?: [number, number, number] }[], opts: { header?: boolean; size?: number } = {}) {
    const size = opts.size ?? 9.5;
    const lead = size * 1.55;
    this.ensure(lead + 2);
    this.y -= lead;
    if (opts.header) this.page.ops.push(`0.93 0.94 0.95 rg ${MARGIN} ${(this.y - 4).toFixed(2)} ${CONTENT_W.toFixed(2)} ${(lead).toFixed(2)} re f`);
    let x = MARGIN + 4;
    for (const c of cells) {
      const bold = Boolean(opts.header || c.bold);
      let codes = toWinAnsi(c.text.trim());
      const max = c.width - 6;
      if (width(codes, size, bold) > max) {
        const dots = toWinAnsi('...');
        while (codes.length && width([...codes, ...dots], size, bold) > max) codes = codes.slice(0, -1);
        codes = [...codes, ...dots];
      }
      const [r, g, b] = c.color ?? [0.11, 0.14, 0.17];
      this.page.ops.push(`${r} ${g} ${b} rg BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${this.y.toFixed(2)} Td ${pdfString(codes)} Tj ET`);
      x += c.width;
    }
    this.page.ops.push(`0.88 0.89 0.91 RG 0.4 w ${MARGIN} ${(this.y - 4.5).toFixed(2)} m ${PAGE_W - MARGIN} ${(this.y - 4.5).toFixed(2)} l S`);
  }

  /** The width the content area has, for table columns. */
  get contentWidth(): number {
    return CONTENT_W;
  }

  gap(h: number) {
    this.y -= h;
  }

  rule() {
    this.ensure(10);
    this.y -= 6;
    this.page.ops.push(`0.85 0.87 0.9 RG 0.8 w ${MARGIN} ${this.y.toFixed(2)} m ${PAGE_W - MARGIN} ${this.y.toFixed(2)} l S`);
    this.y -= 6;
  }

  /** Keep a heading with at least the next couple of lines. */
  heading(text: string, size = 14) {
    this.ensure(size * 1.4 + 40);
    this.gap(6);
    this.text(text, { size, bold: true, gapAfter: 4 });
  }

  /** The finished file. */
  bytes(): Uint8Array {
    const objs: string[] = [];
    const add = (body: string) => {
      objs.push(body);
      return objs.length; // object number
    };
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add('PAGES'); // placeholder, filled below
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    // Images: binary JPEG bytes carried as Latin-1 characters (one char =
    // one byte), so /Length and the xref offsets stay byte-exact.
    const imgObj = this.imgs.map((im) => {
      let bin = '';
      for (let i = 0; i < im.data.length; i++) bin += String.fromCharCode(im.data[i]);
      return add(
        `<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /${im.components === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>\nstream\n${bin}\nendstream`
      );
    });
    const kids: number[] = [];
    this.pages.forEach((p, i) => {
      const ops = [...p.ops];
      const foot = toWinAnsi(`${this.footer}${this.footer ? ' · ' : ''}page ${i + 1} of ${this.pages.length}`);
      ops.push(`0.42 0.46 0.52 rg BT /F1 8 Tf ${MARGIN} 28 Td ${pdfString(foot)} Tj ET`);
      const stream = ops.join('\n');
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      const annots = p.links.map((l) =>
        add(
          `<< /Type /Annot /Subtype /Link /Rect [${l.x1.toFixed(2)} ${l.y1.toFixed(2)} ${l.x2.toFixed(2)} ${l.y2.toFixed(2)}] /Border [0 0 0] /A << /S /URI /URI ${pdfString(
            [...l.url].map((c) => c.charCodeAt(0)).filter((c) => c >= 32 && c <= 126)
          )} >> >>`
        )
      );
      kids.push(
        add(
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${
            p.images.length ? ` /XObject << ${p.images.map((n) => `/Im${n} ${imgObj[n]} 0 R`).join(' ')} >>` : ''
          } >> /Contents ${content} 0 R${
            annots.length ? ` /Annots [${annots.map((n) => `${n} 0 R`).join(' ')}]` : ''
          } >>`
        )
      );
    });
    objs[1] = `<< /Type /Pages /Kids [${kids.map((n) => `${n} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n%âãÏÓ\n';
    const offsets: number[] = [];
    objs.forEach((body, i) => {
      offsets.push(out.length);
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    // Every character above is a single byte (content is ASCII; the
    // header's marker and image data are Latin-1), so byte offsets =
    // string offsets.
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}
