'use client';
// "What guests complain about" — Fujin AI 2.0 (Dec 1, 2026).
// The frankness differentiator, shipping as an honest empty state
// first. The slot is always visible — hiding it would imply no
// complaints exist. Never a fabricated complaint, a softened
// paraphrase, a complaint without a source, or an AI summary above
// the reviews.
import { ACTIVITY_COMPLAINTS_EMPTY, STAY_COMPLAINTS_EMPTY, wikivoyageNoteLine, type ReviewSlotState } from '../../lib/reviewSlots';

export default function ComplaintsSlot({
  kind,
  city,
  slot,
  guideNote,
}: {
  kind: 'stay' | 'activity';
  city?: string;
  slot?: ReviewSlotState;
  // Wikivoyage carve-out: a verbatim negative traveller note from
  // curated guide content (quote + source + date) — framed as guide
  // content, never as a guest review.
  guideNote?: { quote: string; source: string; date: string };
}) {
  const empty = kind === 'stay' ? STAY_COMPLAINTS_EMPTY : ACTIVITY_COMPLAINTS_EMPTY;
  return (
    <div className="f2-complaints">
      <h5>What guests complain about</h5>
      {slot && slot.state === 'data' ? (
        <p>
          “{slot.quote}” — mentioned in reviews · {slot.source} · {slot.sourceDate}
          {slot.url ? (
            <>
              {' '}
              <a href={slot.url} target="_blank" rel="noreferrer">
                Read the reviews
              </a>
            </>
          ) : null}
        </p>
      ) : guideNote && city ? (
        <p>{wikivoyageNoteLine(city, guideNote.source, guideNote.date, guideNote.quote)}</p>
      ) : (
        <p>{empty}</p>
      )}
    </div>
  );
}
