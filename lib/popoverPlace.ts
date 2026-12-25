// Where a dropdown panel goes (owner report, Dec 25 2026: booking-bar
// dropdowns were cut off by the hero / search card, which clip with
// overflow:hidden). Panels are drawn in a fixed layer on <body>, so no
// ancestor can clip them; this pure function places that layer against
// the field it belongs to, inside the viewport.
//
//  - Opens downward when the space below fits the panel (or is the
//    larger side); otherwise flips above the field.
//  - Horizontally: starts at the field's left edge, never past the
//    viewport margin on either side; width is at least the field's
//    width, at most the viewport minus both margins.
//  - maxHeight is the space on the chosen side, so a long list scrolls
//    inside the panel instead of running off the screen.

export type Rect = { top: number; left: number; bottom: number; right: number; width: number; height: number };
export type Placement = { top: number; left: number; width: number; maxHeight: number; above: boolean };

export function placePopover(
  anchor: Rect,
  want: { width: number; height: number; minWidth?: number },
  viewport: { width: number; height: number },
  gap = 6,
  margin = 8,
): Placement {
  const maxW = Math.max(0, viewport.width - margin * 2);
  const width = Math.min(maxW, Math.max(want.width, want.minWidth ?? 0, anchor.width));
  let left = anchor.left;
  if (left + width > viewport.width - margin) left = viewport.width - margin - width;
  if (left < margin) left = margin;
  const below = viewport.height - anchor.bottom - gap - margin;
  const aboveSpace = anchor.top - gap - margin;
  const above = want.height > below && aboveSpace > below;
  const maxHeight = Math.max(120, Math.floor(above ? aboveSpace : below));
  const h = Math.min(want.height, maxHeight);
  const top = above ? anchor.top - gap - h : anchor.bottom + gap;
  return { top: Math.round(top), left: Math.round(left), width: Math.round(width), maxHeight, above };
}

// How far to scroll the page so a panel that does not fit below its
// field can still open below it, fully visible, instead of flipping
// over the fields above or being cut short. Never scrolls the field
// under the header (keepTop) and never past the end of the page.
// Returns 0 when no scroll is needed or none would help.
export function scrollToFit(
  anchor: Rect,
  panelHeight: number,
  viewportHeight: number,
  scrollRoom: number, // how far the page can still scroll down
  gap = 6,
  margin = 8,
  keepTop = 72,
): number {
  const below = viewportHeight - anchor.bottom - gap - margin;
  if (panelHeight <= below) return 0;
  const need = Math.ceil(panelHeight - below);
  const most = Math.max(0, Math.min(scrollRoom, anchor.top - keepTop));
  return most >= need ? need : 0;
}
