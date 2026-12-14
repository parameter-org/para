// Today: the plan studied by, what the queue holds, how today has gone, and one button to
// start. Enter starts too.

import { useEffect } from "react";
import type { CourseSnapshot, QueueView, Stats } from "../types";
import { ago, daysTo, minutes, percent, recallText, WhyBadge } from "./shared";

export function Today({
  course,
  queue,
  stats,
  onStart,
  onPlans,
  onQueue,
}: {
  course: CourseSnapshot;
  queue: QueueView | null;
  stats: Stats | null;
  onStart: () => void;
  onPlans: () => void;
  onQueue: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Enter" || event.defaultPrevented || event.metaKey || event.ctrlKey) return;
      if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLInputElement) return;
      event.preventDefault();
      onStart();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStart]);

  const items = queue?.items ?? [];
  const due = items.filter((item) => item.why === "due").length;
  const fresh = items.filter((item) => item.why === "new").length;
  const practice = items.filter((item) => item.why === "practice").length;
  const today = stats?.days[0];
  const plan = queue?.plan ?? null;
  const left = plan?.until ? daysTo(plan.until) : null;
  const learned = course.topics.filter((topic) => topic.dueInDays != null).length;
  const waits = course.topics
    .map((topic) => topic.dueInDays)
    .filter((wait): wait is number => wait != null && wait > 0);

  return (
    <div className="view today">
      <div className="work wide">
        <p className="eyebrow">
          <span className="where">
            <span className="status">{course.title}</span>
          </span>
        </p>
        <h1 className="prompt">Today</h1>

        <div className="plan-line">
          <span className="label">Studying</span>
          <strong>{plan ? plan.title : "The whole course"}</strong>
          {plan ? <span className="badge">{plan.mode === "practice" ? "Practice" : "Schedule"}</span> : null}
          {left != null ? (
            <span className={left <= 3 ? "badge urgent" : "badge"}>
              {left > 0 ? `${left} days to go` : left === 0 ? "Today" : "Past"}
            </span>
          ) : null}
          <button type="button" className="text" onClick={onPlans}>
            Change
          </button>
        </div>

        <div className="tiles">
          {plan?.mode === "practice" ? (
            <Tile value={practice} label="questions to practise" />
          ) : (
            <>
              <Tile value={due} label="reviews due" />
              <Tile
                value={fresh}
                label={
                  queue?.newPerDay != null
                    ? `new topics ready (${queue.startedToday} of ${queue.newPerDay} started today)`
                    : "new topics ready"
                }
              />
            </>
          )}
          <Tile value={`${learned}/${course.topics.length}`} label="topics learned" />
          <Tile
            value={today ? today.answers : "–"}
            label={
              today && today.answers > 0
                ? `answers today, ${percent(today.passed, today.answers)} right`
                : "answers today"
            }
          />
          <Tile value={today ? minutes(today.seconds) : "–"} label="studied today" />
          <Tile value={stats ? stats.streak : "–"} label={stats?.streak === 1 ? "day in a row" : "days in a row"} />
        </div>

        <div className="actions start">
          <button type="button" className="primary big" data-start aria-keyshortcuts="Enter" onClick={onStart}>
            {items.length ? "Start" : "Open the session"} <kbd>↵</kbd>
          </button>
          {!items.length ? (
            <span className="quiet">
              Nothing to ask now.{waits.length ? ` The next review is ${untilText(Math.min(...waits))}.` : ""}
            </span>
          ) : null}
        </div>

        {items.length ? (
          <section className="panel">
            <header className="panel-head">
              <h2>Up next</h2>
              <button type="button" className="text" onClick={onQueue}>
                The whole queue ({items.length})
              </button>
            </header>
            <ol className="rows">
              {items.slice(0, 6).map((item) => (
                <li key={`${item.topic} ${item.question}`} className="row">
                  <WhyBadge why={item.why} />
                  <span className="row-title">{item.title}</span>
                  <span className="row-meta">
                    {item.recall != null ? `recall ${recallText(item.recall)}` : "not started"}
                    {item.why === "practice" ? ` · asked ${ago(item.lastAskedDays)}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function untilText(days: number): string {
  if (days < 1) return `in about ${Math.max(1, Math.round(days * 24))} hours`;
  return `in about ${Math.round(days)} days`;
}

function Tile({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="tile">
      <span className="tile-value">{value}</span>
      <span className="tile-label">{label}</span>
    </div>
  );
}

export { Tile };
