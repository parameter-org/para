// Home: everything between sessions on one page. What you are studying and a button to
// start; how today has gone; what comes next; and every course with its topics. The plan
// is a choice here, not a place: plans are files, and the file is where a plan is edited.

import { open as chooseFolder } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useEffect, useState } from "react";
import { explain, libraryAdd, libraryAddExample, libraryRemove, listExamples, plansFolder, studyBy } from "../api";
import type {
  CourseEntry,
  CourseStats,
  CourseView,
  Diagnostic,
  Example,
  PlanSummary,
  QueueView,
  Status,
} from "../types";
import { ago, daysTo, holds, minutes, percent, recallText, TopicActions, together, until, WhyBadge } from "./shared";

const STATUS: Record<Status, string> = {
  locked: "Locked",
  new: "New",
  learning: "Learning",
  due: "Due",
  retained: "Learned",
};

const UP_NEXT = 8;

export function Home({
  courses,
  entries,
  queue,
  plans,
  stats,
  onStart,
  onStats,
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
  /** The queue or a plan changed. */
  onChanged: () => void;
  /** A course joined or left the library. */
  onLibraryChanged: () => void;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Enter" || event.defaultPrevented || event.metaKey || event.ctrlKey) return;
      const target = event.target;
      if (
        target instanceof HTMLButtonElement ||
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      event.preventDefault();
      onStart();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStart]);

  const items = queue?.items ?? [];
  const plan = queue?.plan ?? null;
  const practice = plan?.mode === "practice";
  const count = (why: string) => items.filter((item) => item.why === why).length;
  const all = together(stats);
  const today = all?.days[0];
  const week = all?.days.slice(0, 7) ?? [];
  const recalls = week.reduce((total, day) => total + day.recalls, 0);
  const recalled = week.reduce((total, day) => total + day.recalled, 0);
  const left = plan?.until ? daysTo(plan.until) : null;
  const several = courses.length > 1;
  const choose = (id: string | null) => studyBy(id).then(onChanged, (reason) => setFailed(explain(reason)));
  // Practice of one topic is a choice while it is the plan studied by.
  const choices = plan && plan.origin === "topic" ? [plan, ...plans] : plans;

  return (
    <div className="view home">
      <div className="work wide">
        <header className="home-head">
          <div className="plan-pick">
            <span className="label">Studying</span>
            <select
              aria-label="What to study"
              value={plan?.id ?? ""}
              onChange={(event) => choose(event.target.value || null)}
            >
              <option value="">
                {several ? `Every course (${courses.length})` : (courses[0]?.title ?? "Nothing yet")}
              </option>
              {choices.map((one) => (
                <option key={one.id} value={one.id} disabled={one.broken}>
                  {one.title}
                  {one.course && several ? ` · ${one.course}` : ""}
                  {one.broken ? " (has a problem)" : ""}
                </option>
              ))}
            </select>
            {plan?.path ? (
              <button type="button" className="text" onClick={() => revealItemInDir(plan.path ?? "")}>
                Edit
              </button>
            ) : null}
            <button
              type="button"
              className="text"
              title="Your plans are TOML files in this folder"
              onClick={() => plansFolder().then(revealItemInDir, (reason) => setFailed(explain(reason)))}
            >
              Plans folder
            </button>
            {left != null ? (
              <span className={left <= 3 ? "badge urgent" : "badge"}>
                {left > 0 ? `${left} days to go` : left === 0 ? "Today" : "Past"}
              </span>
            ) : null}
          </div>
          {plan?.notes.length ? <p className="plan-note">{plan.notes.join(" · ")}</p> : null}

          <div className="start-row">
            <button
              type="button"
              className="primary big"
              data-start
              aria-keyshortcuts="Enter"
              disabled={!courses.length}
              onClick={onStart}
            >
              Start <kbd>↵</kbd>
            </button>
            <span className="start-counts">
              {!courses.length
                ? "Add a course to start."
                : !items.length
                  ? "Nothing to ask now."
                  : practice
                    ? `${count("practice")} questions to practise`
                    : `${count("due") + count("continuing") + count("pinned")} to review · ${count("new")} new`}
            </span>
          </div>

          <button type="button" className="stats-strip" onClick={onStats} title="All your numbers">
            <span>
              <strong>{today ? today.answers : 0}</strong> answered today
              {today?.answers ? `, ${percent(today.passed, today.answers)} right` : ""}
            </span>
            <span>
              <strong>{minutes(today?.seconds ?? 0)}</strong> today
            </span>
            <span>
              <strong>{all?.streak ?? 0}</strong> {all?.streak === 1 ? "day" : "days"} in a row
            </span>
            <span>
              <strong>{percent(recalled, recalls)}</strong> recalled after a gap this week
            </span>
            <span className="more">Stats →</span>
          </button>
        </header>

        {failed ? (
          <p className="error" role="alert">
            {failed}
          </p>
        ) : null}

        {items.length ? (
          <section className="panel">
            <header className="panel-head">
              <h2>Up next</h2>
              {items.length > UP_NEXT ? (
                <button type="button" className="text" onClick={() => setShowAll(!showAll)}>
                  {showAll ? "Fewer" : `All ${items.length}`}
                </button>
              ) : null}
            </header>
            <ol className="rows numbered">
              {(showAll ? items : items.slice(0, UP_NEXT)).map((item) => (
                <li key={`${item.course} ${item.topic} ${item.question}`} className="row">
                  <WhyBadge why={item.why} />
                  <span className="row-title">
                    {item.title}
                    <span className="row-sub">
                      {several ? item.courseTitle : ""}
                      {several && practice ? " · " : ""}
                      {practice ? `${item.question}, asked ${ago(item.lastAskedDays)}` : ""}
                    </span>
                  </span>
                  <span className="row-meta">
                    {item.recall != null ? `recall ${recallText(item.recall)}` : "not started"}
                  </span>
                  <TopicActions
                    course={item.course}
                    topic={item.topic}
                    preferred={holds(queue?.prefer, item.course, item.topic)}
                    pinned={holds(queue?.pinned ? [queue.pinned] : [], item.course, item.topic)}
                    aside={null}
                    onDone={onChanged}
                  />
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {queue?.setAside.length ? (
          <details className="panel set-aside">
            <summary className="panel-head">
              <h2>Set aside</h2>
              <span className="label">{queue.setAside.length}</span>
            </summary>
            <ul className="rows">
              {queue.setAside.map((item) => (
                <li key={`${item.course} ${item.topic}`} className="row">
                  <span className="badge">{item.why === "suspended" ? "Suspended" : "Skipped"}</span>
                  <span className="row-title">
                    {item.title}
                    {several ? <span className="row-sub">{item.courseTitle}</span> : null}
                  </span>
                  <span className="row-meta">
                    {item.until ? `until ${new Date(item.until * 1000).toLocaleString()}` : "until you bring it back"}
                  </span>
                  <TopicActions
                    course={item.course}
                    topic={item.topic}
                    preferred={false}
                    pinned={false}
                    aside={item.why}
                    onDone={onChanged}
                  />
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        <section className="courses-list">
          <header className="panel-head">
            <h2>Courses</h2>
          </header>
          {entries.map((entry) => {
            const course = courses.find((one) => one.id === entry.id);
            return (
              <Course
                key={entry.root}
                entry={entry}
                course={course ?? null}
                queue={queue}
                onChanged={onChanged}
                onPractise={(topic) =>
                  studyBy(`topic/${entry.id}/${topic}`).then(
                    () => {
                      onChanged();
                      onStart();
                    },
                    (reason) => setFailed(explain(reason)),
                  )
                }
                onRemove={() =>
                  libraryRemove(entry.id, entry.root).then(onLibraryChanged, (reason) => setFailed(explain(reason)))
                }
              />
            );
          })}
          <AddCourse entries={entries} onAdded={onLibraryChanged} />
        </section>
      </div>
    </div>
  );
}

/** One course: a line with where it stands, which opens to its topics. */
function Course({
  entry,
  course,
  queue,
  onChanged,
  onPractise,
  onRemove,
}: {
  entry: CourseEntry;
  course: CourseView | null;
  queue: QueueView | null;
  onChanged: () => void;
  onPractise: (topic: string) => void;
  onRemove: () => void;
}) {
  const topics = course?.topics ?? [];
  const learned = topics.filter((topic) => topic.dueInDays != null).length;
  const due = topics.filter((topic) => topic.status === "due").length;
  return (
    <details className="course" data-course={entry.id}>
      <summary>
        <span className="course-title">{entry.title}</span>
        <span className="row-meta">
          {entry.open ? `${learned} of ${topics.length} learned · ${due} due` : "has a problem, not studied"}
        </span>
        {topics.length ? (
          <span className="progress" role="img" aria-label={`${learned} of ${topics.length} learned`}>
            <span style={{ width: `${(learned / topics.length) * 100}%` }} />
          </span>
        ) : null}
      </summary>
      {entry.diagnostics.length ? <Problems items={entry.diagnostics} /> : null}
      <ul className="rows">
        {topics.map((topic) => {
          const aside =
            queue?.setAside.find((item) => item.course === entry.id && item.topic === topic.id)?.why ?? null;
          const preferred = holds(queue?.prefer, entry.id, topic.id);
          return (
            <li key={topic.id} className="row topic-row">
              <span className={`badge status-${topic.status}`}>{aside ? "Set aside" : STATUS[topic.status]}</span>
              <span className="row-title">
                {preferred ? <span title="Priority">★ </span> : null}
                {topic.title}
              </span>
              <span className="row-meta">
                {topic.recall != null ? `recall ${recallText(topic.recall)}` : "–"}
                {topic.dueInDays != null ? ` · due ${until(topic.dueInDays)}` : ""}
              </span>
              {topic.status === "locked" ? (
                <span className="row-actions quiet-note">Needs what it requires first</span>
              ) : (
                <span className="row-actions">
                  {!aside ? (
                    <button
                      type="button"
                      className="chip"
                      title="Practise only this topic"
                      onClick={() => onPractise(topic.id)}
                    >
                      Practise
                    </button>
                  ) : null}
                  <TopicActions
                    course={entry.id}
                    topic={topic.id}
                    preferred={preferred}
                    pinned={holds(queue?.pinned ? [queue.pinned] : [], entry.id, topic.id)}
                    aside={aside}
                    onDone={onChanged}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="course-foot">
        <span className="row-sub">{entry.root}</span>
        <button type="button" className="text" onClick={onRemove}>
          Remove from library
        </button>
      </p>
    </details>
  );
}

/** Add a course: one that ships with the app, or any folder. */
function AddCourse({ entries, onAdded }: { entries: CourseEntry[]; onAdded: () => void }) {
  const [examples, setExamples] = useState<Example[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [refused, setRefused] = useState<CourseEntry | null>(null);

  useEffect(() => {
    listExamples().then(setExamples, (reason) => setFailed(explain(reason)));
  }, []);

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

  const titles = new Set(entries.map((entry) => entry.title));
  const left = examples.filter((example) => !titles.has(example.title));
  return (
    <div className="add-course">
      <div className="add-buttons courses">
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
          Add a course folder…
        </button>
        {left.map((example) => (
          <button
            key={example.name}
            type="button"
            className="text"
            disabled={busy}
            title={example.description}
            onClick={() => add(() => libraryAddExample(example.name))}
          >
            + {example.title}
          </button>
        ))}
        {busy ? <span className="quiet">Reading and building the course…</span> : null}
      </div>
      {refused ? (
        <div>
          <p className="error">{refused.title} has problems and was not added. Fix these, then add it again.</p>
          <Problems items={refused.diagnostics} />
        </div>
      ) : null}
      {failed ? (
        <p className="error" role="alert">
          {failed}
        </p>
      ) : null}
    </div>
  );
}

function Problems({ items }: { items: Diagnostic[] }) {
  return (
    <ul className="report aside" aria-label="Course validation">
      {items.map((item) => (
        <li key={`${item.path} ${item.message}`}>
          <span className="kind">{item.severity}</span>
          {item.message}
          {item.path ? <span className="where">{item.path}</span> : null}
        </li>
      ))}
    </ul>
  );
}
