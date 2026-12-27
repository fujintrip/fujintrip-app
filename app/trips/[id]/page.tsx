// A trip page (Dec 12, 2026): the full plan, free to read and reuse,
// with post-trip reviews from the travelers who took it.
import { planTotal } from '../../../lib/tripLogic';
import SiteFooter from '../../../components/site/SiteFooter';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import LibraryHeader from '../../../components/library/LibraryHeader';
import ReviewForm from '../../../components/library/ReviewForm';
import ActivityPing from '../../../components/ActivityPing';
import s from '../../../components/library/Library.module.css';
import { getTrip, listPublicTrips, reviewOf, reviewsForRoots } from '../../../lib/tripStore';
import OwnerActions from '../../../components/library/OwnerActions';
import { PackageTours } from '../../../components/partners/PartnerStrip';
import { authConfigured, currentOwner, signedInUserId } from '../../../lib/owner';
import { affiliatesFromEnv } from '../../../lib/affiliateEnv';
import { EatLikeALocal } from '../../../components/planner/BookAndEat';
import { CLERK_SIGN_IN_URL } from '../../../lib/auth';
import { destinationSlug, idFromSlug, isIndexable, isPublicReview, isReviewDue, libraryCard, planComplete, publicPlan, reviewStats, shownAuthor, viewTrip, tripPath } from '../../../lib/tripLibrary';
import { SITE_URL } from '../../../lib/routePages';
import { formatUsd, googleMapsUrl, travelerLabel, tripNights } from '../../../lib/tripPlan';
import { leadPhotoFor } from '../../../lib/data';
import { assemblePlan, type PlanLine } from '../../../lib/planAssembly';
import { coveredNights } from '../../../lib/offerGuard';
import { coverage, priceTag, sourceLine } from '../../../lib/priceLabel';
import { chosenTotal } from '../../../lib/tripPlan';

export const dynamic = 'force-dynamic';

async function load(segment: string) {
  // /trips/rome-5-days-<id>: the id is the last 11 characters.
  const id = idFromSlug(segment);
  if (!id) return null;
  // Owner first: right after sign-in this moves the browser's trips to the account.
  const { ownerId } = await currentOwner({ create: false });
  const trip = await getTrip(id).catch(() => null);
  if (!trip) return null;
  // Owner: the whole plan. Anyone else: the masked copy of a public plan;
  // a private or hidden trip is a 404 (viewTrip → planForViewer).
  const view = viewTrip(trip, ownerId);
  if (!view) return null;
  const isOwner = view.isOwner;
  const root = trip.forkedFrom ?? trip.id;
  const reviews = (await reviewsForRoots([root])).get(root) ?? [];
  const mine = isOwner && ownerId ? await reviewOf(trip.id, ownerId) : null;
  const plan = view.plan;
  // The one address of this trip; the words come from cities and days only.
  const path = tripPath(trip.id, publicPlan(trip.plan));
  return { trip, isOwner, reviews, mine, plan, path };
}

/** Other public plans for the same city, best rated first. */
async function related(city: string, selfId: string, root: string) {
  if (!city) return [];
  const trips = (await listPublicTrips(city, 12, 'top').catch(() => [])).filter((t) => t.id !== selfId && t.id !== root && (t.forkedFrom ?? t.id) !== root);
  const reviews = await reviewsForRoots(trips.map((t) => t.id)).catch(() => new Map());
  return trips.slice(0, 4).map((t) => libraryCard(t, reviews.get(t.id) ?? []));
}

/** A map of the trip's area (OpenStreetMap) and its route on Google Maps. */
function mapOf(plan: { stops: { city: string; lat: number; lng: number }[] }) {
  const pts = plan.stops.filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng) && (x.lat !== 0 || x.lng !== 0));
  if (!pts.length) return null;
  const lats = pts.map((x) => x.lat);
  const lngs = pts.map((x) => x.lng);
  const pad = 0.15;
  const box = [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad].map((n) => n.toFixed(4)).join(',');
  const embed = `https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${pts[0].lat.toFixed(5)},${pts[0].lng.toFixed(5)}`;
  const route = pts.length > 1 ? `https://www.google.com/maps/dir/${pts.map((x) => encodeURIComponent(x.city)).join('/')}` : googleMapsUrl(pts[0].city, '');
  return { embed, route, many: pts.length > 1 };
}

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const data = await load(params.id);
  if (!data) return { title: 'Fujin — Trip not found' };
  // What search engines and link previews see is always the public copy.
  const { trip, path } = data;
  const plan = publicPlan(trip.plan);
  const title = `Fujin — ${plan.title}: ${plan.days.length}-day itinerary`;
  const description = (plan.summary || `A ${plan.days.length}-day plan for ${plan.stops.map((x) => x.city).join(', ')}.`).slice(0, 160);
  const url = `${SITE_URL}${path}`;
  const photo = leadPhotoFor(plan.stops[0]?.city ?? plan.title, plan.stops.map((x) => x.city));
  // Search engines only get public plans with real substance; private ones are noindex.
  const indexable = trip.visibility === 'public' && !trip.hidden && isIndexable(plan);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'article', ...(photo ? { images: [{ url: photo }] } : {}) },
    twitter: { card: photo ? 'summary_large_image' : 'summary', title, description },
    robots: indexable ? undefined : { index: false, follow: true },
  };
}

const BUDGET_TEXT = { under: 'Spent less than planned', on: 'Budget about right', over: 'Spent more than planned' } as const;

/** One line of the plan: what, its price label, and its own booking link. */
function PlanRow({ line: l }: { line: PlanLine }) {
  const tag = l.item ? priceTag(l.item) : null;
  const photo = l.item?.photo;
  return (
    <li>
      <time>{l.time}</time>
      <div>
        {photo && (
          <figure style={{ margin: '0 0 6px' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt={l.title} loading="lazy" style={{ width: '100%', maxWidth: 360, height: 160, objectFit: 'cover', borderRadius: 12, display: 'block' }} />
            <figcaption className={s.muted} style={{ fontSize: 11 }}>
              {photo.creditUrl ? <a href={photo.creditUrl} target="_blank" rel="noopener noreferrer">{`Photo: ${photo.credit ?? photo.source}`}</a> : `Photo: ${photo.credit ?? photo.source}`}
              {photo.license ? ` · ${photo.license}` : ''}
            </figcaption>
          </figure>
        )}
        <b>{l.title}</b>
        {l.place && (
          <>
            {' '}
            <a href={googleMapsUrl(l.place, l.city)} target="_blank" rel="noopener noreferrer">{l.place}
            </a>
          </>
        )}
        {l.description && <p>{l.description}</p>}
        <p>
          {l.item && tag && (
            <>
              <b>{l.item.usd === 0 ? 'Free' : formatUsd(l.item.usd)}</b>{` · ${sourceLine(l.item)} `}
            </>
          )}
          {!l.item && l.estPerPerson !== null && <>{`${l.estPerPerson === 0 ? 'Free' : `~${formatUsd(l.estPerPerson)} per person, estimate`} `}</>}
          {l.link ? (
            <a className={s.lineLink} href={l.link.url} target="_blank" rel="sponsored noopener noreferrer" data-source={l.link.source} title={[l.link.hint, l.link.disclosure].filter(Boolean).join(' ')}>
              {l.link.label}
            </a>
          ) : (
            l.note
          )}
          {l.derived && l.link && l.note && <>{` ${l.note}`}</>}
        </p>
      </div>
    </li>
  );
}

export default async function TripPage({ params }: { params: { id: string } }) {
  const data = await load(params.id);
  if (!data) notFound();
  const { trip, plan, isOwner, reviews, mine, path } = data;
  // Old and partial addresses go to the one address (bookmarks keep working).
  if (params.id !== path.slice('/trips/'.length)) permanentRedirect(path);
  const root = trip.forkedFrom ?? trip.id;
  const more = trip.visibility === 'public' ? await related(plan.stops[0]?.city ?? '', trip.id, root) : [];
  const map = mapOf(plan);
  const pricedOn = trip.updatedAt.slice(0, 10);
  const complete = planComplete(trip.plan);
  const stats = reviewStats(reviews);
  const shown = reviews.filter(isPublicReview);
  const photo = leadPhotoFor(plan.stops[0]?.city ?? plan.title, plan.stops.map((x) => x.city));
  const due = isOwner && isReviewDue(plan);
  const nights = tripNights(plan);
  // The same picks, lines and tracked links as the planner and the PDF.
  const picks = plan.chosen ?? [];
  const view = assemblePlan(plan, picks, affiliatesFromEnv());
  const total = planTotal(plan, picks);
  const covers = coverage(picks, coveredNights(plan, picks));
  const lines = [...view.days.flatMap((d) => d.lines), ...view.extras];
  const auth = authConfigured();
  // Same rule as the download route: no working sign-in means no download link, only the sign-in prompt (Dec 25, 2026).
  const signedIn = auth && Boolean(await signedInUserId());
  const downloadHref = signedIn ? `/api/trips/${trip.id}/download` : `${CLERK_SIGN_IN_URL}?redirect_url=${encodeURIComponent(`/?pdf=${trip.id}`)}`;
  // Structured data so search engines understand the page is an itinerary.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TouristTrip',
    name: plan.title,
    description: plan.summary,
    url: `${SITE_URL}${path}`,
    ...(photo ? { image: photo } : {}),
    touristType: plan.children ? 'Family' : undefined,
    itinerary: {
      '@type': 'ItemList',
      itemListElement: plan.days.map((d, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: { '@type': 'TouristAttraction', name: `Day ${d.day}: ${d.title || d.city}`, description: d.summary || undefined, address: d.city ? { '@type': 'PostalAddress', addressLocality: d.city } : undefined },
      })),
    },
    ...(stats.count
      ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: stats.avgOverall, reviewCount: stats.count, bestRating: 5, worstRating: 1 } }
      : {}),
  };

  return (
    <div className={s.page}>
      <LibraryHeader />
      {trip.visibility === 'public' && (
        <ActivityPing
          item={{
            kind: 'viewed',
            title: plan.title,
            sub: [`${nights} night${nights === 1 ? '' : 's'}`, plan.stops.slice(0, 3).map((x) => x.city).join(' → ')].filter(Boolean).join(' · '),
            href: path,
            ...(photo ? { photo } : {}),
            ...(stats.count && stats.avgOverall ? { rating: { score: stats.avgOverall, reviews: stats.count, source: 'Fujin travellers' } } : {}),
            ...(total.totalUsd > 0 ? { price: { amount: total.totalUsd, label: `${total.liveUsd > 0 ? "partly live, " : ""}estimate as planned, ${pricedOn}` } } : {}),
          }}
        />
      )}
      {trip.visibility === 'public' && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      )}
      <div className={s.wrap}>
        <p className={s.muted} style={{ margin: '0 0 12px' }}>
          <Link href="/trips">Trip library</Link>
          {plan.stops[0] && (
            <>
              {' › '}
              <Link href={`/trips/d/${destinationSlug(plan.stops[0].city)}`}>{`${plan.stops[0].city} itineraries`}</Link>
            </>
          )}
        </p>
        <div className={s.tripHero} style={photo ? { backgroundImage: `linear-gradient(180deg,rgba(0,0,0,.05) 30%,rgba(0,0,0,.7)),url(${photo})` } : undefined}>
          <div>
            <h1>{plan.title}</h1>
            <div className={s.facts}>
              {!isOwner && plan.travelMonth && <span>{plan.travelMonth}</span>}
              <span>{`${plan.days.length} days · ${nights} nights`}</span>
              <span>{travelerLabel(plan)}</span>
              <span>{`${plan.pace} pace`}</span>
              <span>{plan.budget === 'mid' ? 'mid-range' : plan.budget}</span>
              <span>{stats.count ? 'shared by a traveler' : 'AI plan · not reviewed yet'}</span>
              {trip.visibility !== 'public' && <span>Private — only you can see this</span>}
            </div>
          </div>
        </div>

        <div className={s.cols}>
          <div>
            {plan.summary && <p style={{ fontSize: 16, marginTop: 0 }}>{plan.summary}</p>}
            {!view.fromPicks && <div className={s.tiers}>
              {plan.tiers.map((t) => (
                <div key={t.name} className={s.tier}>
                  <b>{t.name}</b>
                  <strong>{formatUsd(t.totalUsd)}</strong>
                  <p>{t.note || 'estimate'}</p>
                </div>
              ))}
            </div>}
            {view.fromPicks && (
              <section className={s.box}>
                {total.totalUsd > 0 && (
                  <p>
                    <b>{formatUsd(total.totalUsd)}</b>{` for ${travelerLabel(plan)}: ${[total.liveUsd > 0 && `${formatUsd(total.liveUsd)} from live prices`, total.estimateUsd > 0 && `${formatUsd(total.estimateUsd)} estimated`, total.unpriced > 0 && `${total.unpriced} not priced`].filter(Boolean).join(', ')}.`}</p>
                )}
                <p className={s.muted}>{`Covered: ${covers.covered}. Not covered: ${covers.not}.`}</p>
                <p className={s.muted}>{`Prices as planned on ${pricedOn}. “Live” means seen on the partner's site that day; prices change, so check before you book. Estimates are Fujin's, not quotes.`}</p>
              </section>
            )}
            {view.days.map((d) => (
              <section key={d.day} className={s.day}>
                <div className={s.kicker}>{`Day ${d.day}${d.city ? ` · ${d.city}` : ''}`}
                </div>
                <h3>{d.title}</h3>
                {d.summary && <p className={s.muted}>{d.summary}</p>}
                {d.free && <p className={s.muted}>{d.lines.length ? 'The rest of this day is free.' : 'A free day.'}</p>}
                <ol className={s.acts}>
                  {d.lines.map((l) => (
                    <PlanRow key={l.key} line={l} />
                  ))}
                </ol>
              </section>
            ))}
            {view.extras.length > 0 && (
              <section className={s.day}>
                <h3>Extras, not part of the total</h3>
                <ol className={s.acts}>
                  {view.extras.map((l) => (
                    <PlanRow key={l.key} line={l} />
                  ))}
                </ol>
              </section>
            )}
            {map && (
              <section className={s.box} aria-label="Map">
                <h2>Map</h2>
                <iframe title={`Map of ${plan.stops.map((x) => x.city).join(', ')}`} src={map.embed} loading="lazy" style={{ width: '100%', height: 280, border: 0, borderRadius: 12 }} />
                <p className={s.muted} style={{ fontSize: 12 }}>
                  <a href={map.route} target="_blank" rel="noopener noreferrer">
                    {map.many ? 'The route on Google Maps ↗' : 'Open in Google Maps ↗'}
                  </a>
                  {' · Map © OpenStreetMap contributors'}
                </p>
              </section>
            )}
            <PackageTours places={[...plan.stops.map((x) => x.city), ...plan.stops.map((x) => x.country)]} />
            {lines.some((l) => l.link) && (
              <p className={s.muted} data-testid="plan-disclosure">
                {`You book and pay on each partner's site.${lines.some((l) => l.link && /may earn/.test(l.link.disclosure)) ? ' Fujin may earn a commission on some of these links. It costs you nothing extra.' : ''}`}
              </p>
            )}
            {(plan.food ?? []).length > 0 && (
              <section className={s.box}>
                <h2>Eat like a local</h2>
                <EatLikeALocal trip={plan} />
              </section>
            )}
            <section className={s.box}>
              <p>
                <a className={s.cta} href={downloadHref}>
                  {signedIn ? 'Download PDF' : 'Download PDF (sign in)'}
                </a>
              </p>
            </section>
            {plan.tips.length > 0 && (
              <section className={s.box}>
                <h2>Good to know</h2>
                <ul>
                  {plan.tips.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </section>
            )}

            <section id="reviews" style={{ marginTop: 24 }}>
              <h2 style={{ font: '700 22px var(--font-display), system-ui' }}>How it went — reviews from travelers who took this trip</h2>
              {shown.length === 0 ? (
                <p className={s.muted}>No reviews yet. Travelers review a trip after it ends.</p>
              ) : (
                <div className={s.reviews}>
                  {shown.map((r) => (
                    <article key={r.id} className={s.review}>
                      <header>
                        <span>
                          <b>{shownAuthor(r.authorName)}</b>
                          {`${r.tripId !== (trip.forkedFrom ?? trip.id) ? ' · reused this plan' : ''} · ${r.createdAt.slice(0, 10)}`}
                        </span>
                        <span className={s.stars}>
                          {`${'★'.repeat(r.overall)}${'☆'.repeat(5 - r.overall)}`}
                        </span>
                      </header>
                      <p className={s.muted}>{`Followed the plan ${r.asPlanned}/5 · ${BUDGET_TEXT[r.budget]}${r.actualSpendUsd ? ` · spent ${formatUsd(r.actualSpendUsd)}` : ''}`}
                      </p>
                      {r.highlight && (
                        <p>
                          <em>Loved:</em>{` ${r.highlight}`}
                        </p>
                      )}
                      {r.change && (
                        <p>
                          <em>Would change:</em>{` ${r.change}`}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className={s.side}>
            <div className={s.box}>
              {stats.count ? (
                <>
                  <div className={s.big}>
                    <span className={s.stars}>★</span> {stats.avgOverall}
                  </div>
                  <p className={s.muted}>
                    {`${stats.count} post-trip review${stats.count === 1 ? '' : 's'} · followed the plan ${stats.avgAsPlanned ?? ''}/5 on average`}
                  </p>
                  <div className={s.bars}>
                    {(['under', 'on', 'over'] as const).map((k) => (
                      <div key={k}>
                        <span>{k === 'under' ? 'Under' : k === 'on' ? 'On budget' : 'Over'}</span>
                        <span className="track" style={{ display: 'block', background: 'var(--line-soft)', borderRadius: 99 }}>
                          <i style={{ width: `${(stats.budget[k] / stats.count) * 100}%` }} />
                        </span>
                        <span>{stats.budget[k]}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className={s.muted}>Not reviewed yet.</p>
              )}
              {trip.reuseCount > 0 && <p className={s.muted} style={{ marginTop: 10 }}>{`Reused by ${trip.reuseCount} traveler${trip.reuseCount === 1 ? '' : 's'}`}</p>}
            </div>
            <div className={s.box}>
              <h3>{isOwner ? 'Your trip' : 'Like this trip?'}</h3>
              <p className={s.muted} style={{ marginBottom: 12 }}>
                {isOwner
                  ? 'Open it in the planner to change anything with Fujin AI.'
                  : 'Use it as it is, or remix it in chat: your dates, budget and departure city. Opening it is instant and free.'}
              </p>
              {!isOwner && (
                <p className={s.muted} style={{ marginBottom: 12 }} data-testid="no-ai-note">
                  <b>No AI needed — saved plan.</b> Use copies this itinerary straight into your planner with no AI call. Prices come along as estimates from {pricedOn} and booking links are rebuilt from today&apos;s partner links; Fujin AI runs only if you ask for a change.
                </p>
              )}
              <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: 0 }}>
                <Link className={s.cta} href={`/?reuse=${trip.id}`} data-cta="use">
                  {isOwner ? 'Open in planner' : 'Use this trip'}
                </Link>
                {!isOwner && (
                  <Link className={s.ghost} href={`/?reuse=${trip.id}&remix=1`} data-cta="remix">
                    Remix in chat
                  </Link>
                )}
              </p>
            </div>
            {isOwner && <OwnerActions id={trip.id} visibility={trip.visibility} ownerPrivate={trip.plan.ownerPrivate === true} complete={complete} />}
            {more.length > 0 && (
              <div className={s.box}>
                <h3>{`More ${plan.stops[0]?.city ?? ''} trips`}</h3>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {more.map((c) => (
                    <li key={c.id}>
                      <Link href={c.path}>{c.title}</Link>
                      <span className={s.muted}>{` · ${c.days} days${c.reviewCount ? ` · ★ ${c.avgOverall}` : ''}`}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {isOwner && (
              <div className={s.box} id="review">
                <h3>{mine ? 'Update your review' : 'How did it go?'}</h3>
                {due ? (
                  <ReviewForm tripId={trip.id} isPublic={trip.visibility === 'public'} />
                ) : (
                  <p className={s.muted}>{`You can review this trip once it ends${plan.endDate ? ` (${plan.endDate})` : ''}. We'll remind you in the planner.`}</p>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}
