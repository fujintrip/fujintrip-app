'use client';
// Pre-booking Q&A card — Fujin AI 2.0 (Dec 1, 2026).
// Viator reviews are NOT wired yet, so this card has exactly one
// shipping state: the three canonical questions as plain text (not
// answered Q&A) + the honest "coming" line. No answer text, no
// invented pickup point, age limit or cancellation window. The three
// questions are not clickable — a tap does nothing.
// One card per activity leg, inside that leg's block.
import { QA_CANONICAL_QUESTIONS, QA_COMING_LINE } from '../../lib/reviewSlots';

export default function PreBookingQA() {
  return (
    <div className="f2-qa-card">
      <h5>Questions before you book</h5>
      <ul>
        {QA_CANONICAL_QUESTIONS.map((q) => (
          <li key={q}>{q}</li>
        ))}
      </ul>
      <p>{QA_COMING_LINE}</p>
    </div>
  );
}
