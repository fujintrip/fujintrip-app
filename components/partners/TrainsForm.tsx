"use client";
// The Trains form (P1, Jan 2 2027): From, To, Date, Travelers. The answer
// comes from lib/trainSearch on the page, with no request and no AI: the
// real line between the two cities and where to book it. Neither booking
// link takes a route, so the card says to enter it there.
import { useState, type FormEvent } from "react";
import lib from "../library/Library.module.css";
import s from "./TrainsForm.module.css";
import { datePickerProps } from "../../lib/datePicker";
import {
  todayIso,
  trainAnswer,
  trainPlannerQuery,
  type TrainAnswer,
  type TrainQuery,
} from "../../lib/trainSearch";

export default function TrainsForm({ omioHref }: { omioHref: string }) {
  const [q, setQ] = useState<TrainQuery>({
    from: "",
    to: "",
    date: "",
    travelers: 1,
  });
  const [answer, setAnswer] = useState<TrainAnswer | null>(null);
  const errors = answer?.kind === "invalid" ? answer.errors : {};
  const set = (k: keyof TrainQuery, v: string | number) =>
    setQ((cur) => ({ ...cur, [k]: v }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setAnswer(trainAnswer(q, omioHref));
  };

  const plannerHref = `/planner?q=${encodeURIComponent(trainPlannerQuery(q))}`;
  const err = (k: keyof TrainQuery) =>
    errors[k] ? (
      <p className={s.err} id={`train-${k}-err`} role="alert">
        {errors[k]}
      </p>
    ) : null;

  return (
    <>
      <form
        className={s.form}
        onSubmit={submit}
        noValidate
        aria-label="Find a train"
        data-testid="trains-form"
      >
        <div className={s.field}>
          <label htmlFor="train-from">From</label>
          <input
            id="train-from"
            name="from"
            autoComplete="off"
            placeholder="Rome"
            value={q.from}
            onChange={(e) => set("from", e.target.value)}
            aria-invalid={Boolean(errors.from)}
            aria-describedby={errors.from ? "train-from-err" : undefined}
            maxLength={80}
          />
          {err("from")}
        </div>
        <div className={s.field}>
          <label htmlFor="train-to">To</label>
          <input
            id="train-to"
            name="to"
            autoComplete="off"
            placeholder="Florence"
            value={q.to}
            onChange={(e) => set("to", e.target.value)}
            aria-invalid={Boolean(errors.to)}
            aria-describedby={errors.to ? "train-to-err" : undefined}
            maxLength={80}
          />
          {err("to")}
        </div>
        <div className={s.field}>
          <label htmlFor="train-date">Date</label>
          <input
            id="train-date"
            name="date"
            type="date"
            {...datePickerProps()}
            min={todayIso()}
            value={q.date}
            onChange={(e) => set("date", e.target.value)}
            aria-invalid={Boolean(errors.date)}
            aria-describedby={errors.date ? "train-date-err" : undefined}
          />
          {err("date")}
        </div>
        <div className={s.field}>
          <label htmlFor="train-travelers">Travelers</label>
          <select
            id="train-travelers"
            name="travelers"
            value={q.travelers}
            onChange={(e) => set("travelers", Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          {err("travelers")}
        </div>
        <button type="submit" className={lib.cta}>
          Find trains
        </button>
      </form>
      <div aria-live="polite">
        {answer?.kind === "line" && (
          <section
            className={s.answer}
            data-testid="train-answer"
            data-line={answer.line.id}
          >
            <h2>{`${answer.from} to ${answer.to}: ${answer.line.name}`}</h2>
            {answer.facts.length > 0 && (
              <p className={lib.muted}>{answer.facts.join(" · ")}</p>
            )}
            <p>{answer.enterThere}</p>
            <p className={lib.muted}>
              {answer.link.official
                ? `The railway's own site. Fujin earns nothing on this link.`
                : "Fares change by date, so Fujin shows none here."}
            </p>
            <div className={s.actions}>
              <a
                className={lib.cta}
                href={answer.link.href}
                target="_blank"
                rel={
                  answer.link.earns
                    ? "sponsored noopener noreferrer"
                    : "noopener noreferrer"
                }
                data-source={answer.link.official ? answer.line.id : "omio"}
                data-prefilled="no"
              >
                {`Search on ${answer.link.provider} ↗`}
              </a>
              <a className={s.plan} href={plannerHref}>
                Plan it with Fujin AI
              </a>
            </div>
          </section>
        )}
        {answer?.kind === "none" && (
          <section
            className={s.answer}
            data-testid="train-answer"
            data-line="none"
          >
            <p>{answer.message}</p>
            <div className={s.actions}>
              <a className={s.plan} href={plannerHref}>
                Plan it with Fujin AI
              </a>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
