// Library: the courses the person studies. Every one is open at once and asked from in one
// queue. A course is added from a folder or from the ones that ship with the app; one with
// a problem is listed with what is wrong and is not studied until it is fixed. Taking a
// course out keeps its answers in the log, so adding it back picks up where it left off.

import { open as chooseFolder } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { explain, libraryAdd, libraryAddExample, libraryRemove, listExamples } from "../api";
import type { CourseEntry, CourseView, Diagnostic, Example } from "../types";

export function Library({
  entries,
  courses,
  onChanged,
}: {
  entries: CourseEntry[];
  courses: CourseView[];
  onChanged: () => void;
}) {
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
      if (entry.open) onChanged();
      else setRefused(entry);
    } catch (reason) {
      setFailed(explain(reason));
    } finally {
      setBusy(false);
    }
  }

  const sources = new Set(entries.map((entry) => entry.title));
  const left = examples.filter((example) => !sources.has(example.title));

  return (
    <div className="view">
      <div className="work wide">
        <h1 className="prompt">Library</h1>
        <p className="quiet">
          The courses you study. Para asks from all of them in one queue, taking turns. Taking one out keeps its
          answers, so adding it back picks up where you left off.
        </p>

        {entries.length ? (
          <section className="panel">
            <header className="panel-head">
              <h2>Your courses</h2>
              <span className="label">{entries.length}</span>
            </header>
            <ul className="rows">
              {entries.map((entry) => {
                const view = courses.find((course) => course.id === entry.id);
                const learned = view?.topics.filter((topic) => topic.dueInDays != null).length ?? 0;
                const due = view?.topics.filter((topic) => topic.status === "due").length ?? 0;
                return (
                  <li key={entry.root} className="row library-row">
                    <span className={entry.open ? "badge" : "badge urgent"}>{entry.open ? "Studying" : "Problem"}</span>
                    <span className="row-title">
                      {entry.title}
                      <span className="row-sub">{entry.root}</span>
                    </span>
                    <span className="row-meta">
                      {view ? `${learned}/${view.topics.length} learned · ${due} due` : ""}
                    </span>
                    <span className="row-actions">
                      <button
                        type="button"
                        className="chip"
                        disabled={busy}
                        onClick={() =>
                          libraryRemove(entry.id, entry.root).then(onChanged, (reason) => setFailed(explain(reason)))
                        }
                      >
                        Remove
                      </button>
                    </span>
                    {entry.diagnostics.length ? <Problems items={entry.diagnostics} /> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          <p className="quiet">Your library is empty. Add a course to start.</p>
        )}

        {refused ? (
          <section className="panel">
            <header className="panel-head">
              <h2>{refused.title} has problems</h2>
            </header>
            <p className="quiet">It was not added. Fix these, then add it again.</p>
            <Problems items={refused.diagnostics} />
          </section>
        ) : null}
        {failed ? (
          <p className="error" role="alert">
            {failed}
          </p>
        ) : null}

        <section className="panel">
          <header className="panel-head">
            <h2>Add a course</h2>
          </header>
          {left.length ? (
            <div className="choices courses">
              {left.map((example) => (
                <button
                  key={example.name}
                  type="button"
                  disabled={busy}
                  onClick={() => add(() => libraryAddExample(example.name))}
                >
                  <span>{example.title}</span>
                  {example.description ? <span className="label">{example.description}</span> : null}
                </button>
              ))}
            </div>
          ) : null}
          <div className="actions">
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
            {busy ? <span className="quiet">Reading and building the course…</span> : null}
          </div>
        </section>
      </div>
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
