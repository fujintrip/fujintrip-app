'use client';
// Planner map (Dec 11, 2026 rebuild): every activity with coordinates,
// numbered per day and colored by day, joined day by day. Leaflet +
// free tiles (no key). Loaded client-only via next/dynamic.
import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Popup, ZoomControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { plausiblePin, type TripPlan } from '../../lib/tripPlan';
import { dayColor } from './dayColors';


type Pin = { key: string; lat: number; lng: number; n: number; day: number; title: string; place: string };

function icon(n: number, color: string, active: boolean) {
  const size = active ? 30 : 24;
  return L.divIcon({
    className: '',
    html: `<div style="background:${color};color:#fff;border:2px solid #fff;border-radius:50%;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;font:700 ${active ? 13 : 11}px/1 system-ui,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.35)">${n}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((p) => p.join(',')).join('|');
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) map.setView(points[0], 12);
    else map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

export default function PlannerMap({ trip, focusDay }: { trip: TripPlan; focusDay: number | null }) {
  const pins = useMemo(() => {
    const out: Pin[] = [];
    for (const d of trip.days) {
      let n = 0;
      for (const a of d.activities) {
        if (a.lat === null || a.lng === null) continue;
        if (!plausiblePin(trip, { lat: a.lat, lng: a.lng })) continue; // a coordinate slip, not a place
        n += 1;
        out.push({ key: `${d.day}-${n}`, lat: a.lat, lng: a.lng, n, day: d.day, title: a.title, place: a.place });
      }
    }
    return out;
  }, [trip]);

  const visible = focusDay ? pins.filter((p) => p.day === focusDay) : pins;
  const fitPoints: [number, number][] = visible.length
    ? visible.map((p) => [p.lat, p.lng])
    : trip.stops.map((s) => [s.lat, s.lng]);

  const dark = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';
  const tiles = dark
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  const days = Array.from(new Set(pins.map((p) => p.day)));

  return (
    <MapContainer center={[20, 0]} zoom={2} zoomControl={false} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
      <TileLayer url={tiles} attribution='&copy; OpenStreetMap contributors' />
      <ZoomControl position="bottomright" />
      <Fit points={fitPoints} />
      {pins.length === 0 &&
        trip.stops.map((s, i) => (
          <Marker key={s.city} position={[s.lat, s.lng]} icon={icon(i + 1, '#191e3b', true)}>
            <Popup>{s.city}</Popup>
          </Marker>
        ))}
      {pins.length === 0 && trip.stops.length > 1 && (
        <Polyline positions={trip.stops.map((s) => [s.lat, s.lng] as [number, number])} pathOptions={{ color: '#191e3b', weight: 2, dashArray: '6 6' }} />
      )}
      {days.map((day) => {
        const line = pins.filter((p) => p.day === day).map((p) => [p.lat, p.lng] as [number, number]);
        const faded = focusDay !== null && focusDay !== day;
        return line.length > 1 ? (
          <Polyline key={`line-${day}`} positions={line} pathOptions={{ color: dayColor(day), weight: 3, opacity: faded ? 0.15 : 0.8 }} />
        ) : null;
      })}
      {pins.map((p) => {
        const faded = focusDay !== null && focusDay !== p.day;
        return (
          <Marker key={p.key} position={[p.lat, p.lng]} icon={icon(p.n, dayColor(p.day), !faded)} opacity={faded ? 0.3 : 1}>
            <Popup>
              <strong>
                Day {p.day} · {p.title}
              </strong>
              <br />
              {p.place}
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
