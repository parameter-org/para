// Home: what is waiting, Start (Enter too), what you study by, and a tile for each course,
// which opens its outline. The queue and the stats are links at the foot.

import { open as chooseFolder } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { explain, libraryAdd, libraryAddExample, listExamples, studyBy } from "../api";
import type { CourseEntry, CourseView, Diagnostic, Example, PlanSummary, QueueView } from "../types";
import { daysTo } from "./shared";

export function Home({
  courses,
  entries,
  queue,
  plans,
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
  const left = plan?.until ? daysTo(plan.until) : null;
  const choose = (id: string | null) => studyBy(id).then(onChanged, (reason) => setFailed(explain(reason)));
  const choices = plans.filter((one) => !one.broken);

  let sentence: string;
  if (!courses.length) sentence = "No courses";
  else if (!items.length) sentence = "Nothing due";
  else if (practice) sentence = `${items.length} ${items.length === 1 ? "question" : "questions"}`;
  else {
    const parts = [];
    if (reviews) parts.push(`${reviews} ${reviews === 1 ? "review" : "reviews"}`);
    if (fresh) parts.push(`${fresh} new ${fresh === 1 ? "topic" : "topics"}`);
    sentence = parts.join(" and ");
  }

  return (
    <div className="view home">
      <div className="home-column">
        <h1 className="home-sentence">{sentence}</h1>

        <div className="home-start">
          <button
            type="button"
            className="primary big"
            data-start
            aria-keyshortcuts="Enter"
            disabled={!courses.length}
            onClick={onStart}
          >
            Start
          </button>
          <label className="home-plan">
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
            <span className="home-deadline">{left > 0 ? `${left} days left` : left === 0 ? "Today" : "Ended"}</span>
          ) : null}
        </div>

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
                  {entry.open ? `${learned}/${topics.length}${due ? ` · ${due} due` : ""}` : "Problems"}
                </span>
              </button>
            );
          })}
        </section>
        <div className="home-add">
          <AddCourse entries={entries} onAdded={onLibraryChanged} />
        </div>

        {courses.length ? (
          <nav className="home-foot">
            <button type="button" className="link quiet-link" onClick={onQueue}>
              Queue
            </button>
            <button type="button" className="link quiet-link" onClick={onStats}>
              Stats
            </button>
          </nav>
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
        Add course
      </button>
    );
  }
  const titles = new Set(entries.map((entry) => entry.title));
  const left = examples.filter((example) => !titles.has(example.title));
  return (
    <div className="tile add open">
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
          Folder…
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
      {refused ? <Problems title={refused.title} items={refused.diagnostics} /> : null}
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
