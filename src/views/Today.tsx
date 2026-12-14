// Today: the plan studied by, what the queue holds across every course, how today has gone,
// and one button to start. Enter starts too.

import { useEffect } from "react";
import type { CourseStats, CourseView, QueueView } from "../types";
import { ago, daysTo, minutes, percent, recallText, together, WhyBadge } from "./shared";

export function Today({
  courses,
  queue,
  stats,
  onStart,
  onPlans,
  onQueue,
  onLibrary,
}: {
  courses: CourseView[];
  queue: QueueView | null;
  stats: CourseStats[];
  onStart: () => void;
  onPlans: () => void;
  onQueue: () => void;
  onLibrary: () => void;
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

  if (!courses.length) {
    return (
      <div className="view today">
        <div className="work wide">
          <h1 className="prompt">Today</h1>
          <p className="quiet">Your library is empty.</p>
          <button type="button" className="primary" onClick={onLibrary}>
            Add a course
          </button>
        </div>
      </div>
    );
  }

  const items = queue?.items ?? [];
  const count = (why: string, course?: string) =>
    items.filter((item) => item.why === why && (course == null || item.course === course)).length;
  const all = together(stats);
  const today = all?.days[0];
  const plan = queue?.plan ?? null;
  const left = plan?.until ? daysTo(plan.until) : null;
  const practice = plan?.mode === "practice";
  const learned = courses.reduce((total, course) => total + course.topics.filter((t) => t.dueInDays != null).length, 0);
  const total = courses.reduce((sum, course) => sum + course.topics.length, 0);
  const waits = courses
    .flatMap((course) => course.topics.map((topic) => topic.dueInDays))
    .filter((wait): wait is number => wait != null && wait > 0);

  return (
    <div className="view today">
      <div className="work wide">
        <h1 className="prompt">Today</h1>

        <div className="plan-line">
          <span className="label">Studying</span>
          <strong>
            {plan ? plan.title : courses.length > 1 ? `Every course (${courses.length})` : courses[0].title}
          </strong>
          {plan ? <span className="badge">{practice ? "Practice" : "Schedule"}</span> : null}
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
          {practice ? (
            <Tile value={count("practice")} label="questions to practise" />
          ) : (
            <>
              <Tile value={count("due")} label="reviews due" />
              <Tile
                value={count("new")}
                label={
                  queue?.newPerDay != null
                    ? `new topics ready (${queue.startedToday} of ${queue.newPerDay} started today)`
                    : "new topics ready"
                }
              />
            </>
          )}
          <Tile value={`${learned}/${total}`} label="topics learned" />
          <Tile
            value={today ? today.answers : "–"}
            label={
              today && today.answers > 0
                ? `answers today, ${percent(today.passed, today.answers)} right`
                : "answers today"
            }
          />
          <Tile value={today ? minutes(today.seconds) : "–"} label="studied today" />
          <Tile value={all ? all.streak : "–"} label={all?.streak === 1 ? "day in a row" : "days in a row"} />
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

        {courses.length > 1 ? (
          <section className="panel">
            <header className="panel-head">
              <h2>By course</h2>
            </header>
            <ul className="rows">
              {courses.map((course) => {
                const mine = stats.find((one) => one.id === course.id)?.stats.days[0];
                return (
                  <li key={course.id} className="row">
                    <span className="row-title">{course.title}</span>
                    <span className="row-meta">
                      {practice
                        ? `${count("practice", course.id)} to practise`
                        : `${count("due", course.id)} due · ${count("new", course.id)} new`}
                      {mine ? ` · ${mine.answers} answered today` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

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
                <li key={`${item.course} ${item.topic} ${item.question}`} className="row">
                  <WhyBadge why={item.why} />
                  <span className="row-title">
                    {item.title}
                    {courses.length > 1 ? <span className="row-sub">{item.courseTitle}</span> : null}
                  </span>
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

export function Tile({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="tile">
      <span className="tile-value">{value}</span>
      <span className="tile-label">{label}</span>
    </div>
  );
}
