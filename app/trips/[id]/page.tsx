// A trip page (Dec 12, 2026): the full plan, free to read and reuse,
// with post-trip reviews from the travelers who took it.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import LibraryHeader from '../../../components/library/LibraryHeader';
import ReviewForm from '../../../components/library/ReviewForm';
import s from '../../../components/library/Library.module.css';
import { getTrip, reviewOf, reviewsForRoots } from '../../../lib/tripStore';
import { authConfigured, currentOwner, signedInUserId } from '../../../lib/owner';
import { affiliatesFromEnv } from '../../../lib/affiliateEnv';
import { EatLikeALocal } from '../../../components/planner/BookAndEat';
import { CLERK_SIGN_IN_URL } from '../../../lib/auth';
import { destinationSlug, isIndexable, isPublicReview, isReviewDue, isTripId, publicPlan, reviewStats, shownAuthor } from '../../../lib/tripLibrary';
import { SITE_URL } from '../../../lib/routePages';
import { formatUsd, googleMapsUrl, travelerLabel, tripNights } from '../../../lib/tripPlan';
import { leadPhotoFor } from '../../../lib/data';
import { assemblePlan, type PlanLine } from '../../../lib/planAssembly';
import { coveredNights } from '../../../lib/offerGuard';
import { coverage, priceTag, sourceLine } from '../../../lib/priceLabel';
import { chosenTotal } from '../../../lib/tripPlan';

export const dynamic = 'force-dynamic';

async function load(id: string) {
  if (!isTripId(id)) return null;
  // Owner first: right after sign-in this moves the browser's trips to the account.
  const { ownerId } = await currentOwner({ create: false });
  const trip = await getTrip(id).catch(() => null);
  if (!trip) return null;
  const isOwner = Boolean(ownerId && trip.ownerId === ownerId);
  if (!isOwner && (trip.visibility !== 'public' || trip.hidden)) return null;
  const root = trip.forkedFrom ?? trip.id;
  const reviews = (await reviewsForRoots([root])).get(root) ?? [];
  const mine = isOwner && ownerId ? await reviewOf(trip.id, ownerId) : null;
  return { trip, isOwner, reviews, mine, plan: isOwner ? trip.plan : publicPlan(trip.plan) };
}

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const data = await load(params.id);
  if (!data) return { title: 'Trip not found | FujinTrip' };
  const { plan, trip } = data;
  const title = `${plan.title} — ${plan.days.length}-day itinerary | FujinTrip`;
  const description = (plan.summary || `A ${plan.days.length}-day plan for ${plan.stops.map((x) => x.city).join(', ')}.`).slice(0, 160);
  const url = `${SITE_URL}/trips/${trip.id}`;
  // Search engines only get public plans with real substance.
  const indexable = trip.visibility === 'public' && !trip.hidden && isIndexable(plan);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'article' },
    robots: indexable ? undefined : { index: false, follow: true },
  };
}

const BUDGET_TEXT = { under: 'Spent less than planned', on: 'Budget about right', over: 'Spent more than planned' } as const;

/** One line of the plan: what, its price label, and its own booking link. */
function PlanRow({ line: l }: { line: PlanLine }) {
  const tag = l.item ? priceTag(l.item) : null;
  return (
    <li>
      <time>{l.time}</time>
      <div>
        <b>{l.title}</b>
        {l.place && (
          <>
            {' '}
            <a href={googleMapsUrl(l.place, l.city)} target="_blank" rel="noopener noreferrer">{`📍 ${l.place}`}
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
  const { trip, plan, isOwner, reviews, mine } = data;
  const stats = reviewStats(reviews);
  const shown = reviews.filter(isPublicReview);
  const photo = leadPhotoFor(plan.stops[0]?.city ?? plan.title, plan.stops.map((x) => x.city));
  const due = isOwner && isReviewDue(plan);
  const nights = tripNights(plan);
  // The same picks, lines and tracked links as the planner and the PDF.
  const picks = plan.chosen ?? [];
  const view = assemblePlan(plan, picks, affiliatesFromEnv());
  const total = chosenTotal(picks);
  const covers = coverage(picks, coveredNights(plan, picks));
  const lines = [...view.days.flatMap((d) => d.lines), ...view.extras];
  const auth = authConfigured();
  const signedIn = auth ? Boolean(await signedInUserId()) : true;
  const downloadHref = signedIn ? `/api/trips/${trip.id}/download` : `${CLERK_SIGN_IN_URL}?redirect_url=${encodeURIComponent(`/?pdf=${trip.id}`)}`;
  // Structured data so search engines understand the page is an itinerary.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TouristTrip',
    name: plan.title,
    description: plan.summary,
    url: `${SITE_URL}/trips/${trip.id}`,
    touristType: plan.children ? 'Family' : undefined,
    itinerary: {
      '@type': 'ItemList',
      itemListElement: plan.days.map((d, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: { '@type': 'TouristDestination', name: `Day ${d.day}: ${d.title || d.city}`, description: d.summary || undefined },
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
              <span>{`${plan.days.length} days · ${nights} nights`}</span>
              <span>{travelerLabel(plan)}</span>
              <span>{`${plan.pace} pace`}</span>
              <span>{plan.budget === 'mid' ? 'mid-range' : plan.budget}</span>
              <span>{trip.authorName ? `by ${trip.authorName}` : stats.count ? 'shared by a traveler' : 'AI plan · not reviewed yet'}</span>
              {trip.visibility !== 'public' && <span>🔒 Private — only you can see this</span>}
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
            {lines.some((l) => l.link) && <p className={s.muted}>You book and pay on each partner&apos;s site. FujinTrip may earn a commission on these links. It costs you nothing extra.</p>}
            {(plan.food ?? []).length > 0 && (
              <section className={s.box}>
                <h2>Eat like a local</h2>
                <EatLikeALocal trip={plan} />
              </section>
            )}
            <section className={s.box}>
              <p>
                <a className={s.cta} href={downloadHref}>
                  {signedIn ? '⬇ Download PDF (free)' : '🔒 Sign in to download the PDF (free)'}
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
                  : 'Make it yours free: Fujin AI adapts it to your dates, budget and departure city, with live prices.'}
              </p>
              <Link className={s.cta} href={`/?reuse=${trip.id}`}>
                {isOwner ? 'Open in planner' : 'Use this trip free'}
              </Link>
            </div>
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
    </div>
  );
}
