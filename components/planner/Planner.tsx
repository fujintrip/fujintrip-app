'use client';
// Fujin AI planner — chat on the left, the live trip on the right
// (Dec 11, 2026 rebuild). The AI writes the trip through tools; this
// page streams its reply, renders the plan, map and live prices, and
// keeps the conversation in this browser (localStorage).
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  sanitizeTrip,
  formatUsd,
  googleMapsUrl,
  stopDates,
  travelerLabel,
  tripNights,
  type ActivityKind,
  type TripPlan,
} from '../../lib/tripPlan';
import type { FlightsResult, StaysResult } from '../../lib/plannerAgent';
import { bookingSearchUrl } from '../../lib/bookLinks';
import { GLOBAL_DESTINATIONS, leadPhotoFor } from '../../lib/data';
import { dayColor } from './dayColors';
import s from './Planner.module.css';

const PlannerMap = dynamic(() => import('./PlannerMap'), {
  ssr: false,
  loading: () => <div className={s.mapLoading}>Loading map…</div>,
});

type Msg = { id: string; role: 'user' | 'assistant'; content: string; status?: string; error?: string };
type Saved = { v: 1; messages: Msg[]; trip: TripPlan | null; flights: FlightsResult | null; stays: Record<string, StaysResult> };

const STORE_KEY = 'fujin-planner-v1';
const uid = () => Math.random().toString(36).slice(2, 10);

const STARTERS = [
  '5 days in Lisbon on a budget',
  '10 days in Japan for cherry blossom season',
  'Romantic long weekend in Paris',
  'Inspire me: warm beach in February',
  'Family trip to Costa Rica with 2 kids',
];
const REFINERS = [
  'Make it more relaxed',
  'Add a day trip',
  'Find cheaper hotels',
  'Check flights from New York',
  'More local food spots',
];

const KIND_ICON: Record<ActivityKind, string> = {
  sight: '🏛️',
  food: '🍽️',
  activity: '🎟️',
  nature: '🌿',
  shopping: '🛍️',
  nightlife: '🌙',
  transport: '🚆',
  stay: '🛏️',
};

function fmtDate(iso: string | null, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

// Minimal, safe rich text for chat replies: **bold**, bullets, paragraphs.
function RichText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  const inline = (line: string, key: string): ReactNode[] =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? <strong key={`${key}-${i}`}>{part.slice(2, -2)}</strong> : <Fragment key={`${key}-${i}`}>{part}</Fragment>
    );
  return (
    <>
      {blocks.map((block, bi) => {
        const lines = block.split('\n').filter((l) => l.trim());
        if (lines.length && lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l))) {
          return (
            <ul key={bi}>
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*([-*•]|\d+\.)\s+/, ''), `${bi}-${li}`)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {inline(l.replace(/^#+\s*/, ''), `${bi}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
}

export default function Planner() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [trip, setTrip] = useState<TripPlan | null>(null);
  const [flights, setFlights] = useState<FlightsResult | null>(null);
  const [stays, setStays] = useState<Record<string, StaysResult>>({});
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobileView, setMobileView] = useState<'chat' | 'trip'>('chat');
  const [tab, setTab] = useState<'plan' | 'map' | 'book'>('plan');
  const [focusDay, setFocusDay] = useState<number | null>(null);
  const [tripPulse, setTripPulse] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const loaded = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Restore the last conversation and trip from this browser.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Saved;
        if (saved.v === 1) {
          setMessages((saved.messages ?? []).filter((m) => m.content || m.error));
          setTrip(saved.trip ? sanitizeTrip(saved.trip) : null);
          setFlights(saved.flights ?? null);
          setStays(saved.stays ?? {});
        }
      }
    } catch {
      /* a corrupt store just starts fresh */
    }
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current || busy) return;
    const saved: Saved = { v: 1, messages, trip, flights, stays };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(saved));
    } catch {
      /* storage full or blocked: the session still works */
    }
  }, [messages, trip, flights, stays, busy]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('fujintrip-theme', next);
    } catch {
      /* ignore */
    }
  };

  const patchLast = useCallback((fn: (m: Msg) => Msg) => {
    setMessages((list) => {
      if (!list.length) return list;
      const copy = list.slice();
      copy[copy.length - 1] = fn(copy[copy.length - 1]);
      return copy;
    });
  }, []);

  const send = useCallback(
    async (textIn?: string) => {
      const text = (textIn ?? input).trim();
      if (!text || busy) return;
      setInput('');
      const userMsg: Msg = { id: uid(), role: 'user', content: text };
      const history = [...messages.filter((m) => m.content && !m.error), userMsg].map((m) => ({ role: m.role, content: m.content }));
      setMessages((list) => [...list, userMsg, { id: uid(), role: 'assistant', content: '', status: 'Thinking…' }]);
      setBusy(true);
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      try {
        const res = await fetch('/api/planner', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: history, trip }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const parts = buf.split('\n\n');
          buf = parts.pop() ?? '';
          for (const part of parts) {
            const line = part.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            let ev: Record<string, unknown>;
            try {
              ev = JSON.parse(line.slice(6));
            } catch {
              continue;
            }
            switch (ev.type) {
              case 'text':
                patchLast((m) => ({ ...m, content: m.content + String(ev.delta ?? ''), status: undefined }));
                break;
              case 'status':
                patchLast((m) => ({ ...m, status: String(ev.label ?? '') }));
                break;
              case 'trip':
                setTrip(ev.trip as TripPlan);
                setTripPulse(true);
                setTimeout(() => setTripPulse(false), 1400);
                break;
              case 'flights':
                setFlights(ev.result as FlightsResult);
                break;
              case 'stays': {
                const r = ev.result as StaysResult;
                setStays((prev) => ({ ...prev, [r.city]: r }));
                break;
              }
              case 'error':
                patchLast((m) => ({ ...m, error: String(ev.message ?? 'Something went wrong.'), status: undefined }));
                break;
            }
          }
        }
      } catch (e) {
        if (!(e instanceof DOMException && e.name === 'AbortError')) {
          patchLast((m) => ({ ...m, error: 'Could not reach Fujin AI. Check your connection and try again.', status: undefined }));
        }
      } finally {
        patchLast((m) => ({ ...m, content: m.content.trim(), status: undefined }));
        setBusy(false);
        abortRef.current = null;
        inputRef.current?.focus();
      }
    },
    [input, busy, messages, trip, patchLast]
  );

  const stop = () => abortRef.current?.abort();

  const reset = () => {
    if (busy) stop();
    if (messages.length && !window.confirm('Start a new trip? This clears the current chat and plan.')) return;
    setMessages([]);
    setTrip(null);
    setFlights(null);
    setStays({});
    setFocusDay(null);
    setTab('plan');
    setMobileView('chat');
  };

  const empty = messages.length === 0;

  return (
    <div className={s.app}>
      <header className={s.header}>
        <Link href="/" className={s.logo} aria-label="FujinTrip home">
          <span className={s.logoMark}>風</span>
          <span>
            Fujin<b>Trip</b>
          </span>
        </Link>
        <nav className={s.nav}>
          <Link href="/search">Explore</Link>
          <Link href="/flights">Flights</Link>
          <Link href="/hotels">Stays</Link>
          <Link href="/community">Community</Link>
          <Link href="/account">My Trips</Link>
        </nav>
        <div className={s.headerActions}>
          <button type="button" className={s.ghostBtn} onClick={reset}>
            + New trip
          </button>
          <button type="button" className={s.iconBtn} onClick={toggleTheme} aria-label="Toggle dark mode">
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
        </div>
      </header>

      <div className={s.mobileSwitch} role="tablist">
        <button type="button" role="tab" aria-selected={mobileView === 'chat'} className={mobileView === 'chat' ? s.on : ''} onClick={() => setMobileView('chat')}>
          Chat
        </button>
        <button type="button" role="tab" aria-selected={mobileView === 'trip'} className={mobileView === 'trip' ? s.on : ''} onClick={() => setMobileView('trip')}>
          Your trip {trip && <span className={s.dot} />}
        </button>
      </div>

      <main className={s.main}>
        {/* ---------------- chat ---------------- */}
        <section className={`${s.chat} ${mobileView === 'chat' ? s.showMobile : s.hideMobile}`} aria-label="Chat with Fujin AI">
          <div className={s.chatScroll}>
            {empty ? (
              <div className={s.welcome}>
                <div className={s.avatarLg}>風</div>
                <h1 className={s.welcomeTitle}>Where to next?</h1>
                <p className={s.welcomeSub}>
                  Tell me where you dream of going — or just a vibe. I&apos;ll build a day-by-day plan with a map and live prices in seconds,
                  then refine it with you.
                </p>
                <div className={s.chips}>
                  {STARTERS.map((t) => (
                    <button key={t} type="button" className={s.chip} onClick={() => send(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className={s.thread}>
                {messages.map((m) =>
                  m.role === 'user' ? (
                    <div key={m.id} className={s.userMsg}>
                      {m.content}
                    </div>
                  ) : (
                    <div key={m.id} className={s.aiRow}>
                      <div className={s.avatar}>風</div>
                      <div className={s.aiMsg}>
                        {m.content && <RichText text={m.content} />}
                        {m.status && (
                          <div className={s.status}>
                            <span className={s.spinner} /> {m.status}
                          </div>
                        )}
                        {m.error && <div className={s.errorBox}>{m.error}</div>}
                      </div>
                    </div>
                  )
                )}
                {trip && !busy && (
                  <button type="button" className={`${s.viewTripBtn} ${s.onlyMobile}`} onClick={() => setMobileView('trip')}>
                    View your trip →
                  </button>
                )}
                <div ref={chatEnd} />
              </div>
            )}
          </div>

          <div className={s.composerWrap}>
            {trip && !busy && (
              <div className={s.refiners}>
                {REFINERS.map((t) => (
                  <button key={t} type="button" className={s.chipSm} onClick={() => send(t)}>
                    {t}
                  </button>
                ))}
              </div>
            )}
            <form
              className={s.composer}
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={1}
                placeholder={trip ? 'Ask for changes — "swap day 2 and 3", "cheaper hotels"…' : 'e.g. 7 days in Italy in May, food and history, from Chicago'}
                aria-label="Message Fujin AI"
                maxLength={2000}
              />
              {busy ? (
                <button type="button" className={s.sendBtn} onClick={stop} aria-label="Stop">
                  ■
                </button>
              ) : (
                <button type="submit" className={s.sendBtn} disabled={!input.trim()} aria-label="Send">
                  ↑
                </button>
              )}
            </form>
            <p className={s.fineprint}>Fujin AI can make mistakes. Prices are estimates unless marked live — always confirm before booking.</p>
          </div>
        </section>

        {/* ---------------- trip ---------------- */}
        <section className={`${s.tripPane} ${mobileView === 'trip' ? s.showMobile : s.hideMobile} ${tripPulse ? s.pulse : ''}`} aria-label="Your trip">
          {trip ? (
            <TripView
              trip={trip}
              flights={flights}
              stays={stays}
              tab={tab}
              setTab={setTab}
              focusDay={focusDay}
              setFocusDay={setFocusDay}
              busy={busy}
            />
          ) : (
            <Inspiration onPick={(t) => send(t)} busy={busy} />
          )}
        </section>
      </main>
    </div>
  );
}

function Inspiration({ onPick, busy }: { onPick: (text: string) => void; busy: boolean }) {
  return (
    <div className={s.inspo}>
      <div className={s.inspoHead}>
        <h2>{busy ? 'Your trip is on its way…' : 'Need ideas?'}</h2>
        <p>{busy ? 'The plan, map and prices will appear here.' : 'Tap a destination and Fujin AI will sketch a trip you can shape.'}</p>
      </div>
      <div className={s.inspoGrid}>
        {GLOBAL_DESTINATIONS.slice(0, 8).map((d) => (
          <button
            key={d.name}
            type="button"
            className={s.inspoCard}
            disabled={busy}
            onClick={() => onPick(`Plan a trip to ${d.name}${d.country && d.country !== 'Multiple islands' ? `, ${d.country}` : ''}`)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={d.image} alt="" loading="lazy" />
            <span className={s.inspoText}>
              <b>{d.name}</b>
              <small>{d.blurb}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function TripView({
  trip,
  flights,
  stays,
  tab,
  setTab,
  focusDay,
  setFocusDay,
  busy,
}: {
  trip: TripPlan;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  tab: 'plan' | 'map' | 'book';
  setTab: (t: 'plan' | 'map' | 'book') => void;
  focusDay: number | null;
  setFocusDay: (d: number | null) => void;
  busy: boolean;
}) {
  const photo = useMemo(() => leadPhotoFor(trip.stops[0]?.city ?? trip.title, trip.stops.map((x) => x.city)), [trip]);
  const nights = tripNights(trip);
  const dates =
    trip.startDate && trip.endDate
      ? `${fmtDate(trip.startDate, { month: 'short', day: 'numeric' })} – ${fmtDate(trip.endDate, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : 'Dates flexible';
  const liveCount = (flights?.offers.length ? 1 : 0) + Object.values(stays).filter((r) => r.stays.length).length;

  return (
    <div className={s.tripWrap}>
      <div className={s.tripCol}>
        <div className={s.hero} style={photo ? { backgroundImage: `linear-gradient(180deg,rgba(13,16,35,.05) 30%,rgba(13,16,35,.75)),url(${photo})` } : undefined}>
          <div className={s.heroText}>
            <h2>{trip.title}</h2>
            <div className={s.meta}>
              <span>📅 {dates}</span>
              <span>🌙 {nights} night{nights === 1 ? '' : 's'}</span>
              <span>👥 {travelerLabel(trip)}</span>
              <span className={s.capital}>💰 {trip.budget === 'mid' ? 'Mid-range' : trip.budget}</span>
              <span className={s.capital}>🚶 {trip.pace}</span>
            </div>
          </div>
          {busy && <div className={s.updating}>Updating…</div>}
        </div>

        <div className={s.tabs} role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'plan'} className={tab === 'plan' ? s.tabOn : ''} onClick={() => setTab('plan')}>
            Itinerary
          </button>
          <button type="button" role="tab" aria-selected={tab === 'map'} className={`${tab === 'map' ? s.tabOn : ''} ${s.mapTab}`} onClick={() => setTab('map')}>
            Map
          </button>
          <button type="button" role="tab" aria-selected={tab === 'book'} className={tab === 'book' ? s.tabOn : ''} onClick={() => setTab('book')}>
            Prices & booking {liveCount > 0 && <span className={s.badge}>{liveCount}</span>}
          </button>
        </div>

        {tab === 'map' && (
          <div className={s.mapInline}>
            <PlannerMap trip={trip} focusDay={focusDay} />
          </div>
        )}

        {tab === 'plan' && (
          <div className={s.planBody}>
            {trip.summary && <p className={s.summary}>{trip.summary}</p>}

            <div className={s.tiers}>
              {trip.tiers.map((t) => (
                <div key={t.name} className={`${s.tier} ${t.name === 'Best value' ? s.tierBest : ''}`}>
                  <div className={s.tierName}>
                    {t.name}
                    {t.name === 'Best value' && <span className={s.pick}>Our pick</span>}
                  </div>
                  <div className={s.tierPrice}>{formatUsd(t.totalUsd)}</div>
                  <div className={s.tierSub}>
                    {t.totalUsd !== null && trip.adults + trip.children > 1
                      ? `≈ ${formatUsd(Math.round(t.totalUsd / (trip.adults + trip.children)))} per person · `
                      : ''}
                    estimate
                  </div>
                  {t.note && <div className={s.tierNote}>{t.note}</div>}
                </div>
              ))}
            </div>

            {trip.stops.length > 0 && (
              <div className={s.route}>
                {trip.origin && (
                  <div className={s.routeStop}>
                    <span className={s.routeDot} />
                    <div>
                      <b>{trip.origin}</b>
                      <small>Departure</small>
                    </div>
                  </div>
                )}
                {trip.stops.map((st) => (
                  <div key={st.city} className={s.routeStop}>
                    <span className={`${s.routeDot} ${s.routeDotFill}`} />
                    <div>
                      <b>
                        {st.city}
                        {st.country ? `, ${st.country}` : ''}
                      </b>
                      <small>
                        {st.nights} night{st.nights === 1 ? '' : 's'}
                        {st.stayArea ? ` · Stay: ${st.stayArea}` : ''}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className={s.dayFilter}>
              <button type="button" className={focusDay === null ? s.dayOn : ''} onClick={() => setFocusDay(null)}>
                All days
              </button>
              {trip.days.map((d) => (
                <button
                  key={d.day}
                  type="button"
                  className={focusDay === d.day ? s.dayOn : ''}
                  onClick={() => setFocusDay(focusDay === d.day ? null : d.day)}
                  style={{ ['--day' as string]: dayColor(d.day) }}
                >
                  Day {d.day}
                </button>
              ))}
            </div>

            {trip.days
              .filter((d) => focusDay === null || d.day === focusDay)
              .map((d) => (
                <article key={d.day} className={s.day} style={{ ['--day' as string]: dayColor(d.day) }}>
                  <header className={s.dayHead}>
                    <span className={s.dayNum}>{d.day}</span>
                    <div>
                      <div className={s.dayKicker}>
                        Day {d.day}
                        {d.date ? ` · ${fmtDate(d.date)}` : ''}
                        {d.city ? ` · ${d.city}` : ''}
                      </div>
                      <h3>{d.title || d.city}</h3>
                    </div>
                  </header>
                  {d.summary && <p className={s.daySummary}>{d.summary}</p>}
                  <ol className={s.timeline}>
                    {d.activities.map((a, i) => (
                      <li key={i} className={s.act}>
                        <div className={s.actTime}>{a.time}</div>
                        <div className={s.actIcon} aria-hidden>
                          {KIND_ICON[a.kind]}
                        </div>
                        <div className={s.actBody}>
                          <div className={s.actTitle}>{a.title}</div>
                          {a.place && (
                            <a className={s.actPlace} href={googleMapsUrl(a.place, d.city)} target="_blank" rel="noopener noreferrer">
                              📍 {a.place}
                            </a>
                          )}
                          {a.description && <p>{a.description}</p>}
                          <div className={s.actChips}>
                            {a.durationMin !== null && (
                              <span>⏱ {a.durationMin >= 60 ? `${Math.round((a.durationMin / 60) * 10) / 10} h` : `${a.durationMin} min`}</span>
                            )}
                            {a.estCostUsd !== null && <span>{a.estCostUsd === 0 ? 'Free' : `~${formatUsd(a.estCostUsd)} pp`}</span>}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </article>
              ))}

            {trip.tips.length > 0 && (
              <div className={s.tips}>
                <h3>Good to know</h3>
                <ul>
                  {trip.tips.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {tab === 'book' && <Bookings trip={trip} flights={flights} stays={stays} />}
      </div>

      <aside className={s.mapSide} aria-label="Trip map">
        <PlannerMap trip={trip} focusDay={focusDay} />
      </aside>
    </div>
  );
}

function Bookings({ trip, flights, stays }: { trip: TripPlan; flights: FlightsResult | null; stays: Record<string, StaysResult> }) {
  const legs = stopDates(trip);
  return (
    <div className={s.planBody}>
      <section className={s.bookCard}>
        <h3>✈️ Flights</h3>
        {flights ? (
          <>
            <p className={s.bookMeta}>
              {flights.from} → {flights.to} · {fmtDate(flights.departDate)}
              {flights.returnDate ? ` – ${fmtDate(flights.returnDate)}` : ' · one way'} · {flights.adults} traveler{flights.adults === 1 ? '' : 's'}
            </p>
            {flights.offers.length ? (
              <>
                <span className={flights.live ? s.liveTag : s.testTag}>{flights.source}</span>
                <ul className={s.offerList}>
                  {flights.offers.map((o, i) => (
                    <li key={i}>
                      <div>
                        <b>{o.airline}</b>
                        <small>
                          {o.departTime && o.arriveTime ? `${o.departTime} → ${o.arriveTime} · ` : ''}
                          {o.duration ? `${o.duration} · ` : ''}
                          {o.stops === 0 ? 'Nonstop' : `${o.stops} stop${o.stops > 1 ? 's' : ''}`}
                        </small>
                      </div>
                      <div className={s.offerPrice}>
                        {o.currency === 'USD' ? formatUsd(o.price) : `${o.price.toLocaleString()} ${o.currency}`}
                        <small>total</small>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className={s.muted}>No live fares for this search ({flights.reason ?? 'unavailable'}). Compare on Google Flights instead.</p>
            )}
            <a className={s.bookBtn} href={flights.bookUrl} target="_blank" rel="noopener noreferrer">
              Compare & book flights ↗
            </a>
          </>
        ) : (
          <p className={s.muted}>
            Tell Fujin AI where you&apos;re flying from{trip.startDate ? '' : ' and your dates'} — e.g. &ldquo;check flights from Chicago&rdquo; — to see live fares.
          </p>
        )}
      </section>

      {(legs.length ? legs : trip.stops.map((st) => ({ city: st.city, checkin: '', checkout: '' }))).map((leg) => {
        const r = stays[leg.city];
        const stop = trip.stops.find((st) => st.city === leg.city);
        const url =
          r?.bookUrl ??
          (leg.checkin ? bookingSearchUrl({ city: leg.city, checkin: leg.checkin, checkout: leg.checkout, adults: trip.adults }) : `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(leg.city)}`);
        return (
          <section key={leg.city} className={s.bookCard}>
            <h3>🛏️ Stay in {leg.city}</h3>
            <p className={s.bookMeta}>
              {leg.checkin ? `${fmtDate(leg.checkin)} – ${fmtDate(leg.checkout)}` : 'Dates to be decided'}
              {stop?.stayArea ? ` · Best area: ${stop.stayArea}` : ''}
            </p>
            {r?.stays.length ? (
              <>
                <span className={r.live ? s.liveTag : s.testTag}>{r.source}</span>
                <ul className={s.offerList}>
                  {r.stays.map((h, i) => (
                    <li key={i}>
                      <div>
                        <b>{h.name}</b>
                        <small>
                          {h.stars ? `${'★'.repeat(Math.round(h.stars))} · ` : ''}
                          {h.rating ? `${h.rating.toFixed(1)}/10${h.reviewCount ? ` (${h.reviewCount.toLocaleString()})` : ''} · ` : ''}
                          {h.refundable === true ? 'Free cancellation' : h.refundable === false ? 'Non-refundable' : ''}
                        </small>
                      </div>
                      <div className={s.offerPrice}>
                        {formatUsd(h.total)}
                        <small>{formatUsd(h.nightly)}/night</small>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : r ? (
              <p className={s.muted}>No live rates ({r.reason ?? 'unavailable'}).</p>
            ) : null}
            <a className={s.bookBtn} href={url} target="_blank" rel="noopener noreferrer">
              See stays on Booking.com ↗
            </a>
          </section>
        );
      })}
      <p className={s.fineprint}>FujinTrip doesn&apos;t take payment — you book directly with the airline, hotel or booking site. We may earn a commission on some links.</p>
    </div>
  );
}
