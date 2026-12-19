'use client';
// Planner map (Dec 11, 2026; made a living companion Dec 19): every
// activity with coordinates, numbered per day and coloured by day, joined
// by a dashed route. Pointing at a plan line pulses its pin and choosing it
// glides the map there; tapping a pin opens a small card and marks the
// line. Leaflet + free tiles (no key). Client-only via next/dynamic.
import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Popup, ZoomControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { formatUsd, plausiblePin, type ChosenItem, type TripPlan } from '../../lib/tripPlan';
import type { PlanLine } from '../../lib/planAssembly';
import { BookButton, PriceMark } from './ChoiceFlow';
import type { PlaceCard } from '../../lib/placeCards';
import { dayColor } from './dayColors';
import s from './Planner.module.css';

/** "2:0" = day 2, first activity. Shared with the day cards. */
export type PinKey = string;
export type Focus = { key: PinKey; glide: boolean } | null;
type Pin = { key: PinKey; lat: number; lng: number; n: number; day: number; title: string; place: string; city: string; description: string };

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The same look returns the same icon object. A new object makes Leaflet
// rebuild the pin, which replayed every pin's entrance on each hover.
const icons = new Map<string, L.DivIcon>();
function icon(n: number, color: string, on: boolean, faded: boolean, order: number) {
  const key = [n, color, on, faded, Math.min(order, 12)].join('|');
  const had = icons.get(key);
  if (had) return had;
  const size = on ? 34 : 26;
  const made = L.divIcon({
    className: '',
    html: `<div class="${s.pin} ${on ? s.pinOn : ''}" style="--c:${color};--i:${Math.min(order, 12)};opacity:${faded ? 0.3 : 1};width:${size}px;height:${size}px">${n}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
  icons.set(key, made);
  return made;
}

function Fit({ points, focus, pins }: { points: [number, number][]; focus: Focus; pins: Pin[] }) {
  const map = useMap();
  const key = points.map((p) => p.join(',')).join('|');
  const first = useRef(true);
  const seen = useRef(focus);
  const [sized, setSized] = useState(false);
  // A map with no size yet (a sheet still opening) cannot work out where to
  // go: Leaflet throws on the NaN it gets. Wait for the first real size.
  useEffect(() => {
    if (!sized || points.length === 0) return;
    const animate = !first.current && !still();
    first.current = false;
    if (points.length === 1) map.setView(points[0], 12, { animate });
    else if (animate) map.flyToBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 14, duration: 0.8 });
    else map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 14, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key, sized]);
  useEffect(() => {
    // A focus from before this map opened is not a request to move it.
    if (!sized || focus === seen.current) return;
    seen.current = focus;
    const p = focus?.glide ? pins.find((x) => x.key === focus.key) : null;
    if (!p) return;
    if (still()) map.setView([p.lat, p.lng], Math.max(map.getZoom(), 13), { animate: false });
    else map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 13), { duration: 0.8 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, focus, sized]);
  // Opened inside a sheet that is still growing: measure again.
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      const { x, y } = map.getSize();
      setSized(x > 0 && y > 0);
    });
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

/** A tapped pin: photo and rating from their own sources, and what to do next. */
function PlaceMini({ pin, line, onSwap, onBooked }: { pin: Pin; line: PlanLine | null; onSwap?: (item: ChosenItem) => void; onBooked?: () => void }) {
  const [card, setCard] = useState<PlaceCard | null>(null);
  const name = pin.place || pin.title;
  useEffect(() => {
    let live = true;
    fetch('/api/place-cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [{ name, city: pin.city, kind: 'place' }] }), signal: AbortSignal.timeout(10_000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { cards?: Record<string, PlaceCard | null> } | null) => live && setCard(j?.cards?.[name] ?? null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [name, pin.city]);
  return (
    <div className={s.mini}>
      {card?.photo && (
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={card.photo.url} alt={name} referrerPolicy="no-referrer" onError={(e) => ((e.currentTarget.parentElement as HTMLElement).hidden = true)} />
          <figcaption>
            {card.photo.creditUrl ? (
              <a href={card.photo.creditUrl} target="_blank" rel="noopener noreferrer">
                {[card.photo.credit, card.photo.license, card.photo.source].filter(Boolean).join(' · ')}
              </a>
            ) : (
              [card.photo.credit, card.photo.source].filter(Boolean).join(' · ')
            )}
          </figcaption>
        </figure>
      )}
      <b>{pin.title}</b>
      <small>
        Day {pin.day}
        {pin.place && pin.place !== pin.title ? ` · ${pin.place}` : ''}
      </small>
      {card?.rating && (
        <small>
          ★ {card.rating.value.toFixed(1)}
          {card.rating.count ? ` (${card.rating.count.toLocaleString('en-US')})` : ''} · {card.rating.source}
        </small>
      )}
      <div className={s.miniActs}>
        {line?.item && <PriceMark item={line.item} />}
        {line?.link && <BookButton link={line.link} what={pin.title} className={s.miniBook} onBooked={onBooked} />}
        {onSwap && line?.item && (
          <button type="button" onClick={() => line.item && onSwap(line.item)}>
            Change
          </button>
        )}
      </div>
      {line?.link && <small>{line.link.disclosure}</small>}
    </div>
  );
}

export default function PlannerMap({
  trip,
  day,
  focus,
  dark,
  wheel = false,
  lineOf,
  onPin,
  onSwap,
  onBooked,
}: {
  trip: TripPlan;
  day: number | null;
  focus: Focus;
  dark: boolean;
  wheel?: boolean;
  lineOf: (key: PinKey) => PlanLine | null;
  onPin?: (key: PinKey | null, tapped: boolean) => void;
  onSwap?: (item: ChosenItem) => void;
  onBooked?: () => void;
}) {
  const pins = useMemo(() => {
    const out: Pin[] = [];
    for (const d of trip.days) {
      let n = 0;
      // The number on a pin is its place in the day's list.
      for (const [i, a] of d.activities.entries()) {
        if (a.lat === null || a.lng === null) continue;
        if (!plausiblePin(trip, { lat: a.lat, lng: a.lng })) continue; // a coordinate slip, not a place
        n += 1;
        out.push({ key: `${d.day}:${i}`, lat: a.lat, lng: a.lng, n, day: d.day, title: a.title, place: a.place, city: d.city, description: a.description });
      }
    }
    return out;
  }, [trip]);

  const visible = day ? pins.filter((p) => p.day === day) : pins;
  const fitPoints: [number, number][] = visible.length ? visible.map((p) => [p.lat, p.lng]) : trip.stops.map((x) => [x.lat, x.lng]);
  const days = Array.from(new Set(pins.map((p) => p.day)));
  const stays = (trip.chosen ?? [])
    .filter((c) => c.step === 'stay' && !c.own && c.usd !== null)
    .map((c) => ({ c, stop: trip.stops.find((x) => x.city === c.city) ?? (trip.stops.length === 1 ? trip.stops[0] : undefined) }));

  return (
    <MapContainer center={[20, 0]} zoom={2} zoomControl={false} style={{ height: '100%', width: '100%' }} scrollWheelZoom={wheel}>
      <TileLayer
        key={dark ? 'dark' : 'light'}
        url={dark ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}' : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'}
        attribution={dark ? 'Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors' : '&copy; OpenStreetMap contributors'}
      />
      <ZoomControl position="bottomright" />
      <Fit points={fitPoints} focus={focus} pins={pins} />
      {trip.stops.length > 1 && (
        <Polyline positions={trip.stops.map((x) => [x.lat, x.lng] as [number, number])} pathOptions={{ color: dark ? '#fdba74' : '#c2410c', weight: 2, dashArray: '6 7', className: s.routeDraw }} />
      )}
      {pins.length === 0 &&
        trip.stops.map((x, i) => (
          <Marker key={x.city} position={[x.lat, x.lng]} icon={icon(i + 1, '#c2410c', true, false, i)}>
            <Popup>{x.city}</Popup>
          </Marker>
        ))}
      {stays.map(({ c, stop }) =>
        stop ? (
          <Marker
            key={`stay-${stop.city}`}
            position={[stop.lat, stop.lng]}
            interactive={false}
            icon={L.divIcon({ className: '', html: `<span class="${s.priceTag}">Stay ${c.priceKind === 'estimate' ? '~' : ''}${formatUsd(c.usd)}</span>`, iconSize: [0, 0], iconAnchor: [0, 48] })}
          />
        ) : null
      )}
      {days.map((d) => {
        const line = pins.filter((p) => p.day === d).map((p) => [p.lat, p.lng] as [number, number]);
        return line.length > 1 ? <Polyline key={`line-${d}`} positions={line} pathOptions={{ color: dayColor(d), weight: 3, dashArray: '2 8', lineCap: 'round', opacity: day !== null && day !== d ? 0.15 : 0.85 }} /> : null;
      })}
      {pins.map((p, i) => {
        const faded = day !== null && day !== p.day;
        const on = focus?.key === p.key;
        return (
          <Marker
            key={p.key}
            position={[p.lat, p.lng]}
            icon={icon(p.n, dayColor(p.day), on, faded, i)}
            zIndexOffset={on ? 1000 : 0}
            title={p.title}
            alt={`Day ${p.day}, ${p.title}`}
            eventHandlers={{ click: () => onPin?.(p.key, true), mouseover: () => onPin?.(p.key, false), mouseout: () => onPin?.(null, false) }}
          >
            <Popup minWidth={200} maxWidth={220}>
              <PlaceMini pin={p} line={lineOf(p.key)} onSwap={onSwap} onBooked={onBooked} />
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
