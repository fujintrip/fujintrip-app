'use client';
// Day guide (Dec 16, 2026): the open day split into morning / afternoon /
// evening — landmark (Wikipedia text + licensed photo, opening hours,
// tickets link), the food stop (Google rating, price level, hours on tap),
// restaurants nearby, travel-time estimates, weather and events for the
// date. Every block names its source and when it was checked; a source
// that isn't connected shows nothing rather than a guess.
import { useEffect, useState } from 'react';
import type { TripDay, TripPlan } from '../../lib/tripPlan';
import { dayParts, partAnchor, routedLabel, type DayPartName } from '../../lib/dayGuide';
import type { RoutedLeg } from '../../lib/geoapify';
import { checkedLabel } from '../../lib/checkedLabel';
import { embedsForCities } from '../../lib/socialEmbeds';
import type { WeatherResult } from '../../lib/weather';
import type { EventsResult } from '../../lib/ticketmaster';
import type { NearbyResult } from '../../lib/foursquare';
import type { WikiLandmark } from '../../lib/wikipedia';
import type { PlaceDetails } from '../../lib/googlePlaces';
import { RatingChip, type Rating } from './TripExtras';
import s from './Planner.module.css';

type GuidePart = {
  part: DayPartName;
  landmark: { name: string; wiki: WikiLandmark | null; osm: { openingHours: string | null; website: string | null; checkedAt: string | null } | null; ticketsUrl: string } | null;
  nearbyFood: NearbyResult;
};
type GuideResponse = {
  date: string | null;
  weather: WeatherResult | null;
  events: EventsResult | null;
  parts: GuidePart[];
  legs?: (RoutedLeg | null)[];
  attributions: {
    weather: { text: string; url: string };
    osm: { text: string; url: string };
    geoapify?: { text: string; url: string };
    geoapifyOsm?: { text: string; url: string };
  };
};

const PART_LABEL: Record<DayPartName, string> = { morning: '🌅 Morning', afternoon: '☀️ Afternoon', evening: '🌙 Evening' };
const guideCache = new Map<string, GuideResponse>();

function PlaceDetailsButton({ name, city }: { name: string; city: string }) {
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');
  const [details, setDetails] = useState<PlaceDetails | null>(null);
  const [reason, setReason] = useState('');
  async function load() {
    setState('loading');
    const r = await fetch('/api/place-details', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, city }) })
      .then((x) => x.json())
      .catch(() => null);
    setDetails(r?.details ?? null);
    setReason(r?.details ? '' : r?.configured === false ? 'Place details aren’t available right now.' : 'Google has no details for this place.');
    setState('done');
  }
  if (state === 'idle') {
    return (
      <button type="button" className={s.linkBtnBtn} onClick={load}>
        Hours, prices & reviews (Google)
      </button>
    );
  }
  if (state === 'loading') return <small className={s.checked}>Loading from Google…</small>;
  if (!details) return <small className={s.checked}>{reason}</small>;
  return (
    <div className={s.gDetails}>
      {details.photo && (
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={details.photo.url} alt={details.name} loading="lazy" />
          <figcaption>
            Photo:{' '}
            {details.photo.authors.map((a, i) => (
              <span key={i}>
                {i ? ', ' : ''}
                {a.url ? (
                  <a href={a.url} target="_blank" rel="noopener noreferrer">
                    {a.name}
                  </a>
                ) : (
                  a.name
                )}
              </span>
            ))}{' '}
            · Google Maps
          </figcaption>
        </figure>
      )}
      <p>
        {details.rating !== null && `★ ${details.rating.toFixed(1)}${details.reviewCount ? ` (${details.reviewCount.toLocaleString('en-US')})` : ''} · `}
        {details.priceLevel ? `${details.priceLevel} · ` : ''}
        {details.openNow === null ? '' : details.openNow ? 'Open now · ' : 'Closed now · '}
        <a href={details.mapsUrl ?? '#'} target="_blank" rel="noopener noreferrer">
          Google Maps
        </a>{' '}
        · {checkedLabel(details.checkedAt)}
      </p>
      {details.hours.length > 0 && (
        <details>
          <summary>Opening hours</summary>
          <ul className={s.guideTips}>
            {details.hours.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </details>
      )}
      {details.reviews.length > 0 && (
        <details>
          <summary>{details.reviews.length} recent Google review{details.reviews.length === 1 ? '' : 's'}</summary>
          <ul className={s.reviewsList}>
            {details.reviews.map((r, i) => (
              <li key={i}>
                <b>
                  {r.authorUrl ? (
                    <a href={r.authorUrl} target="_blank" rel="noopener noreferrer">
                      {r.author}
                    </a>
                  ) : (
                    r.author
                  )}
                </b>
                {r.rating !== null ? ` · ★ ${r.rating}` : ''}
                {r.when ? ` · ${r.when}` : ''}
                <p>{r.text}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function DayGuide({ trip, day, ratings }: { trip: TripPlan; day: TripDay; ratings: Record<string, Rating> }) {
  const parts = dayParts(day);
  const stop = trip.stops.find((st) => st.city === day.city) ?? trip.stops[0];
  const sig = `${day.city}|${day.date ?? ''}|${day.activities.map((a) => a.place || a.title).join('|')}`;
  const [guide, setGuide] = useState<GuideResponse | null>(guideCache.get(sig) ?? null);
  // Every leg of the day in order — sent for routing; answers come back
  // in the same order.
  const allLegs = parts.flatMap((p) => p.legs);

  useEffect(() => {
    if (guideCache.has(sig)) {
      setGuide(guideCache.get(sig)!);
      return;
    }
    setGuide(null);
    let alive = true;
    fetch('/api/day-guide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        city: day.city,
        date: day.date,
        lat: stop?.lat ?? null,
        lng: stop?.lng ?? null,
        parts: parts.map((p) => ({
          part: p.part,
          landmark: p.landmark ? { name: p.landmark.place || p.landmark.title, lat: p.landmark.lat, lng: p.landmark.lng } : null,
          anchor: partAnchor(p),
        })),
        legs: allLegs.slice(0, 8).map((l) => ({ from: l.fromPt, to: l.toPt, mode: l.mode === 'walk' ? 'walk' : 'transit' })),
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: GuideResponse | null) => {
        if (!alive || !j) return;
        guideCache.set(sig, j);
        setGuide(j);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  if (!parts.length) return null;
  const weatherDay = guide?.weather?.state === 'ok' ? guide.weather.days.find((w) => w.date === day.date) ?? null : null;
  const embeds = embedsForCities([day.city]);

  return (
    <section className={s.dayGuide} aria-label={`Day ${day.day} guide`}>
      <h3 className={s.sectionTitle}>Day {day.day} guide</h3>

      <div className={s.dgTop}>
        {weatherDay && guide?.weather?.state === 'ok' ? (
          <span>
            {weatherDay.summary}, {weatherDay.tempMinC}–{weatherDay.tempMaxC}°C
            {weatherDay.rainChancePct !== null ? ` · ${weatherDay.rainChancePct}% rain` : ''}{' '}
            <small className={s.checked}>
              <a href={guide.attributions.weather.url} target="_blank" rel="noopener noreferrer">
                {guide.attributions.weather.text}
              </a>{' '}
              · {checkedLabel(guide.weather.checkedAt)}
              {guide.weather.disclaimer ? ` · ${guide.weather.disclaimer}` : ''}
            </small>
          </span>
        ) : guide?.weather?.state === 'ok' && day.date ? (
          <small className={s.checked}>🌤️ The forecast runs to {guide.weather.coversUntil}; this day comes into range closer to the trip.</small>
        ) : guide?.weather && guide.weather.state === 'too_far' ? (
          <small className={s.checked}>🌤️ {guide.weather.reason}</small>
        ) : null}
        {guide?.events?.state === 'ok' && guide.events.events.length > 0 && (
          <div>
            <b>🎫 On this date</b>
            <ul className={s.guideTips}>
              {guide.events.events.map((e) => (
                <li key={e.url}>
                  <a href={e.url} target="_blank" rel="noopener noreferrer">
                    {e.name}
                  </a>
                  {e.time ? ` · ${e.time}` : ''}
                  {e.venue ? ` · ${e.venue}` : ''}
                </li>
              ))}
            </ul>
            <small className={s.checked}>Ticketmaster · {checkedLabel(guide.events.checkedAt)}</small>
          </div>
        )}
      </div>

      {parts.map((p) => {
        const live = guide?.parts.find((x) => x.part === p.part);
        const lm = live?.landmark ?? null;
        const foodKey = p.food ? `${day.city}|${p.food.place || p.food.title}` : '';
        return (
          <div key={p.part} className={s.dgPart}>
            <h4>{PART_LABEL[p.part]}</h4>
            {p.landmark && (
              <div className={s.dgBlock}>
                <b>🏛️ {p.landmark.place || p.landmark.title}</b>
                {lm?.wiki && (
                  <div className={s.dgWiki}>
                    {lm.wiki.photo && (
                      <figure>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={lm.wiki.photo.url} alt={lm.wiki.title} loading="lazy" />
                        <figcaption>
                          <a href={lm.wiki.photo.fileUrl} target="_blank" rel="noopener noreferrer">
                            {lm.wiki.photo.author}
                          </a>{' '}
                          ·{' '}
                          {lm.wiki.photo.licenseUrl ? (
                            <a href={lm.wiki.photo.licenseUrl} target="_blank" rel="noopener noreferrer">
                              {lm.wiki.photo.license}
                            </a>
                          ) : (
                            lm.wiki.photo.license
                          )}{' '}
                          · Wikimedia Commons
                        </figcaption>
                      </figure>
                    )}
                    <p>
                      {lm.wiki.extract}{' '}
                      <small className={s.checked}>
                        <a href={lm.wiki.url} target="_blank" rel="noopener noreferrer">
                          Wikipedia
                        </a>{' '}
                        (CC BY-SA) · {checkedLabel(lm.wiki.checkedAt)}
                      </small>
                    </p>
                  </div>
                )}
                {lm?.osm?.openingHours && (
                  <p className={s.dgMeta}>
                    🕘 {lm.osm.openingHours}{' '}
                    <small className={s.checked}>
                      <a href={guide!.attributions.osm.url} target="_blank" rel="noopener noreferrer">
                        {guide!.attributions.osm.text}
                      </a>
                      {lm.osm.checkedAt ? ` · ${checkedLabel(lm.osm.checkedAt)}` : ''}
                    </small>
                  </p>
                )}
                <div className={s.unlockBtns}>
                  {lm?.ticketsUrl && (
                    <a className={s.linkBtn} href={lm.ticketsUrl} target="_blank" rel="noopener noreferrer sponsored">
                      Tickets & tours (Viator) ↗
                    </a>
                  )}
                  {lm?.osm?.website && (
                    <a className={s.linkBtn} href={lm.osm.website} target="_blank" rel="noopener noreferrer">
                      Official site ↗
                    </a>
                  )}
                  <PlaceDetailsButton name={p.landmark.place || p.landmark.title} city={day.city} />
                </div>
              </div>
            )}
            {p.food && (
              <div className={s.dgBlock}>
                <b>🍽️ {p.food.place || p.food.title}</b> <RatingChip rating={ratings[foodKey]} />
                <div className={s.unlockBtns}>
                  <PlaceDetailsButton name={p.food.place || p.food.title} city={day.city} />
                </div>
              </div>
            )}
            {live?.nearbyFood.state === 'ok' && live.nearbyFood.places.length > 0 && (
              <div className={s.dgBlock}>
                <small>Also near here</small>
                <ul className={s.guideTips}>
                  {live.nearbyFood.places.slice(0, 4).map((f) => (
                    <li key={f.id}>
                      {f.name}
                      {f.category ? ` · ${f.category}` : ''}
                      {f.distanceM !== null ? ` · ${f.distanceM} m` : ''}
                    </li>
                  ))}
                </ul>
                <small className={s.checked}>
                  {live.nearbyFood.source === 'Geoapify' ? (
                    <>
                      <a href={guide?.attributions.geoapify?.url ?? 'https://www.geoapify.com/'} target="_blank" rel="noopener noreferrer">
                        Powered by Geoapify
                      </a>{' '}
                      · © OpenStreetMap contributors
                    </>
                  ) : live.nearbyFood.source === 'OpenStreetMap' ? (
                    '© OpenStreetMap contributors'
                  ) : (
                    'Foursquare'
                  )}{' '}
                  · not rated here ·{' '}
                  {checkedLabel(live.nearbyFood.checkedAt)}
                </small>
              </div>
            )}
            {p.legs.length > 0 && (
              <ul className={s.dgLegs}>
                {p.legs.map((l, i) => {
                  const routed = guide?.legs?.[allLegs.indexOf(l)] ?? null;
                  return (
                    <li key={i}>
                      {(routed ? routed.mode === 'walk' : l.mode === 'walk') ? '🚶' : l.mode === 'unknown' ? '↔️' : '🚇'} {l.from} → {l.to}:{' '}
                      {routed ? (
                        <>
                          {routedLabel(routed)}{' '}
                          <small className={s.checked}>
                            {guide?.attributions.geoapify && (
                              <a href={guide.attributions.geoapify.url} target="_blank" rel="noopener noreferrer">
                                {guide.attributions.geoapify.text}
                              </a>
                            )}{' '}
                            · {guide?.attributions.geoapifyOsm?.text}
                          </small>
                        </>
                      ) : (
                        l.label
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}

      {embeds.length > 0 && (
        <div className={s.dgSocial}>
          <b>From travellers on social media</b>
          <div className={s.videoRow}>
            {embeds.map((e) =>
              e.platform === 'tiktok' ? (
                <figure key={e.url}>
                  <iframe src={e.embedUrl} title={`TikTok by ${e.creator}`} loading="lazy" allow="encrypted-media; fullscreen" />
                  <figcaption>
                    <a href={e.url} target="_blank" rel="noopener noreferrer">
                      {e.creator} on TikTok
                    </a>
                    {e.note ? ` · ${e.note}` : ''}
                  </figcaption>
                </figure>
              ) : (
                <a key={e.url} className={s.linkBtn} href={e.url} target="_blank" rel="noopener noreferrer">
                  {e.creator} on Instagram{e.note ? ` · ${e.note}` : ''} ↗
                </a>
              )
            )}
          </div>
        </div>
      )}

      <p className={s.fineprint} style={{ textAlign: 'left' }}>
        Travel times are rough estimates from straight-line distance. Places come from your plan; check hours and prices before you go.
      </p>
    </section>
  );
}
