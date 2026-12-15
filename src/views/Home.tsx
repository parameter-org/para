// Home: one sentence, one button, and your courses. What is waiting and about how long it
// takes; Start, which Enter presses too; what you study by; what comes next; and a tile for
// each course, which opens its outline. This week's numbers sit quietly at the foot.

import { open as chooseFolder } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { explain, libraryAdd, libraryAddExample, listExamples, studyBy } from "../api";
import type { CourseEntry, CourseStats, CourseView, Diagnostic, Example, PlanSummary, QueueView } from "../types";
import { daysTo, percent, together } from "./shared";

/** About how long a session of these takes: a review is quick, a new topic has a lesson. */
export function minutesFor(queue: QueueView | null): number {
  const items = queue?.items ?? [];
  const fresh = items.filter((item) => item.why === "new").length;
  const seconds = (items.length - fresh) * 15 + fresh * 120;
  return Math.max(1, Math.round(seconds / 60));
}

export function Home({
  courses,
  entries,
  queue,
  plans,
  stats,
  onStart,
  onStats,
  onQueue,
  onCourse,
  onChanged,
  onLibraryChanged,
}: {
  courses: CourseView[];
  entries: CourseEntry[];
  queue: QueueView | null;
  plans: PlanSummary[];
  stats: CourseStats[];
  onStart: () => void;
  onStats: () => void;
  onQueue: () => void;
  onCourse: (id: string) => void;
  onChanged: () => void;
  onLibraryChanged: () => void;
}) {
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Enter" || event.defaultPrevented || event.metaKey || event.ctrlKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("button, input, select, textarea, [role=dialog]")) return;
      event.preventDefault();
      onStart();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStart]);

  const items = queue?.items ?? [];
  const plan = queue?.plan ?? null;
  const practice = plan?.mode === "practice";
  const reviews = items.filter((item) => item.why !== "new").length;
  const fresh = items.length - reviews;
  const all = together(stats);
  const week = all?.days.slice(0, 7) ?? [];
  const answers = week.reduce((total, day) => total + day.answers, 0);
  const right = week.reduce((total, day) => total + day.passed, 0);
  const left = plan?.until ? daysTo(plan.until) : null;
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const choose = (id: string | null) => studyBy(id).then(onChanged, (reason) => setFailed(explain(reason)));
  const choices = plans.filter((one) => !one.broken);
  const upNext = [...new Map(items.map((item) => [`${item.course} ${item.topic}`, item])).values()].slice(0, 3);

  let sentence: string;
  if (!courses.length) sentence = "Add a course to begin.";
  else if (!items.length) sentence = "You're all caught up.";
  else if (practice) sentence = `${items.length} ${items.length === 1 ? "question" : "questions"} to practise`;
  else {
    const parts = [];
    if (reviews) parts.push(`${reviews} ${reviews === 1 ? "review" : "reviews"}`);
    if (fresh) parts.push(`${fresh} new ${fresh === 1 ? "topic" : "topics"}`);
    sentence = parts.join(" and ");
  }

  return (
    <div className="view home">
      <div className="home-column">
        <p className="home-date">{today}</p>
        <h1 className="home-sentence">{sentence}</h1>
        {items.length ? <p className="home-time">About {minutesFor(queue)} minutes</p> : null}

        <div className="home-start">
          <button
            type="button"
            className="primary big"
            data-start
            aria-keyshortcuts="Enter"
            disabled={!courses.length}
            onClick={onStart}
          >
            {items.length ? "Start" : "Open a session"}
          </button>
          <label className="home-plan">
            <span>Studying</span>
            <select
              aria-label="What to study"
              value={plan?.id ?? ""}
              onChange={(event) => choose(event.target.value || null)}
            >
              <option value="">Every course</option>
              {courses.length > 1
                ? courses.map((course) => (
                    <option key={course.id} value={`only/${course.id}`}>
                      Only {course.title}
                    </option>
                  ))
                : null}
              {plan?.origin === "topic" ? <option value={plan.id}>{plan.title}</option> : null}
              {choices.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.title}
                </option>
              ))}
            </select>
          </label>
          {left != null ? (
            <span className="home-deadline">{left > 0 ? `${left} days to go` : left === 0 ? "Today" : "Ended"}</span>
          ) : null}
        </div>

        {upNext.length ? (
          <p className="home-next">
            <span className="label">Up next</span>
            {upNext.map((item) => item.title).join(" · ")}
            <button type="button" className="link" onClick={onQueue}>
              See all
            </button>
          </p>
        ) : null}

        {failed ? (
          <p className="error" role="alert">
            {failed}
          </p>
        ) : null}

        <section className="home-courses" aria-label="Your courses">
          {entries.map((entry) => {
            const course = courses.find((one) => one.id === entry.id);
            const topics = course?.topics ?? [];
            const learned = topics.filter((topic) => topic.dueInDays != null).length;
            const due = items.filter((item) => item.course === entry.id && item.why !== "new").length;
            return (
              <button
                key={entry.root}
                type="button"
                className={entry.open ? "tile" : "tile broken"}
                data-course={entry.id}
                onClick={() => onCourse(entry.id || entry.root)}
              >
                <span className="tile-title">{entry.title}</span>
                <span className="tile-meter" aria-hidden="true">
                  <span style={{ width: `${topics.length ? (learned / topics.length) * 100 : 0}%` }} />
                </span>
                <span className="tile-meta">
                  {entry.open ? `${learned} of ${topics.length} learned${due ? ` · ${due} due` : ""}` : "Needs fixing"}
                </span>
              </button>
            );
          })}
        </section>
        <div className="home-add">
          <AddCourse entries={entries} onAdded={onLibraryChanged} />
        </div>

        {courses.length ? (
          <button type="button" className="home-week" onClick={onStats}>
            {answers
              ? `This week: ${answers} answers, ${percent(right, answers)} right · ${all?.streak ?? 0} ${all?.streak === 1 ? "day" : "days"} in a row`
              : "No answers this week yet"}
            <span aria-hidden="true"> →</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** A tile to add a course: one that ships with the app, or any folder. */
function AddCourse({ entries, onAdded }: { entries: CourseEntry[]; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [examples, setExamples] = useState<Example[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [refused, setRefused] = useState<CourseEntry | null>(null);

  useEffect(() => {
    if (open) listExamples().then(setExamples, (reason) => setFailed(explain(reason)));
  }, [open]);

  async function add(adding: () => Promise<CourseEntry | null>) {
    setBusy(true);
    setFailed(null);
    setRefused(null);
    try {
      const entry = await adding();
      if (!entry) return;
      if (entry.open) onAdded();
      else setRefused(entry);
    } catch (reason) {
      setFailed(explain(reason));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="link quiet-link" data-add onClick={() => setOpen(true)}>
        + Add a course
      </button>
    );
  }
  const titles = new Set(entries.map((entry) => entry.title));
  const left = examples.filter((example) => !titles.has(example.title));
  return (
    <div className="tile add open">
      <span className="tile-title">Add a course</span>
      <div className="add-buttons">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            add(async () => {
              const folder = await chooseFolder({ directory: true, title: "Add a course folder" });
              return folder ? libraryAdd(folder) : null;
            })
          }
        >
          Choose a folder…
        </button>
        {left.map((example) => (
          <button
            key={example.name}
            type="button"
            className="link"
            disabled={busy}
            title={example.description}
            onClick={() => add(() => libraryAddExample(example.name))}
          >
            {example.title}
          </button>
        ))}
        <button type="button" className="link quiet-link" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      {busy ? <span className="tile-meta">Reading and building the course…</span> : null}
      {refused ? <Problems title={`${refused.title} was not added`} items={refused.diagnostics} /> : null}
      {failed ? <p className="error">{failed}</p> : null}
    </div>
  );
}

export function Problems({ title, items }: { title: string; items: Diagnostic[] }) {
  return (
    <div className="problems">
      <p className="error">{title}</p>
      <ul className="report aside" aria-label="Course validation">
        {items.map((item) => (
          <li key={`${item.path} ${item.message}`}>
            <span className="kind">{item.severity}</span>
            {item.message}
            {item.path ? <span className="where">{item.path}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
