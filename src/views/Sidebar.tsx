// The sidebar, after Things: Today and Stats, then the courses, each with a pie of how much
// of it is learned, and adding a course at the foot.

import { open as chooseFolder } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState } from "react";
import { explain, libraryAdd, libraryAddExample, listExamples } from "../api";
import type { CourseEntry, CourseView, Diagnostic, Example, MilestoneView } from "../types";
import { GearIcon, Pie, PlusIcon } from "./icons";

export function Sidebar({
  chosen,
  onChoose,
  onSearch,
  courses,
  entries,
  dueBy,
  onLibraryChanged,
  settings,
  onSettings,
  milestones,
  milestone,
  onMilestone,
}: {
  /** Each course's milestones, by course id. */
  milestones: Map<string, MilestoneView[]>;
  /** The milestone open, by its title. */
  milestone: string | null;
  onMilestone: (course: string, title: string) => void;
  /** The root of the course shown. */
  chosen: string | null;
  /** Settings is shown. */
  settings: boolean;
  onSettings: () => void;
  onChoose: (id: string) => void;
  /** Open search. */
  onSearch: () => void;
  courses: CourseView[];
  entries: CourseEntry[];
  /** How many reviews each course has due, by course id. */
  dueBy: Map<string, number>;
  onLibraryChanged: () => void;
}) {
  return (
    <nav className="sidebar" aria-label="Courses">
      <div className="sidebar-top" data-tauri-drag-region />
      <button type="button" className="side-search" data-search onClick={onSearch}>
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="4.75" />
          <path d="M10.5 10.5l3.25 3.25" />
        </svg>
        <span>Search</span>
        <kbd>⌘K</kbd>
      </button>

      <div className="side-heading">
        <span>Courses</span>
        <AddCourse entries={entries} onAdded={onLibraryChanged} />
      </div>
      <ul className="side-list">
        {entries.map((entry, index) => {
          const topics = courses.find((one) => one.id === entry.id)?.topics ?? [];
          const learned = topics.filter((topic) => topic.learnedAt != null).length;
          const due = dueBy.get(entry.id) ?? 0;
          const on = chosen === entry.root && milestone == null;
          return (
            <li key={entry.root}>
              <button
                type="button"
                className={`side-item${on ? " on" : ""}${entry.open ? "" : " broken"}`}
                data-course={entry.id}
                title={index < 9 ? `⌘${index + 1}` : undefined}
                onClick={() => onChoose(entry.id || entry.root)}
              >
                <span className="side-icon course">
                  <Pie fraction={topics.length ? learned / topics.length : 0} />
                </span>
                <span className="side-label">{entry.title}</span>
                {!entry.open ? (
                  <span className="side-count warn">!</span>
                ) : due ? (
                  <span className="side-count">{due}</span>
                ) : null}
              </button>
              {(milestones.get(entry.id) ?? []).length ? (
                <ul className="side-list side-sub">
                  {(milestones.get(entry.id) ?? []).map((one) => {
                    const learnedIn = one.holds.filter((topic) =>
                      topics.some((card) => card.id === topic && card.learnedAt != null),
                    ).length;
                    const here = chosen === entry.root && milestone === one.title;
                    return (
                      <li key={one.title}>
                        <button
                          type="button"
                          className={here ? "side-item sub on" : "side-item sub"}
                          data-side-milestone={one.title}
                          onClick={() => onMilestone(entry.id || entry.root, one.title)}
                        >
                          <span className="side-icon">
                            <span className="diamond small" aria-hidden="true" />
                          </span>
                          <span className="side-label">{one.title}</span>
                          <span className="side-count">
                            {one.holds.length ? `${Math.round((learnedIn / one.holds.length) * 100)}%` : ""}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="sidebar-foot">
        <button
          type="button"
          className={settings ? "side-item quiet on" : "side-item quiet"}
          data-settings
          title="⌘,"
          onClick={onSettings}
        >
          <span className="side-icon">
            <GearIcon />
          </span>
          <span className="side-label">Settings</span>
        </button>
      </div>
    </nav>
  );
}

/** Adding a course: any folder, or one that comes with the app. */
function AddCourse({ entries, onAdded }: { entries: CourseEntry[]; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [examples, setExamples] = useState<Example[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [refused, setRefused] = useState<CourseEntry | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    listExamples().then(setExamples, (reason) => setFailed(explain(reason)));
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  async function add(adding: () => Promise<CourseEntry | null>) {
    setBusy(true);
    setFailed(null);
    setRefused(null);
    try {
      const entry = await adding();
      if (!entry) return;
      if (entry.open) {
        setOpen(false);
        onAdded();
      } else setRefused(entry);
    } catch (reason) {
      setFailed(explain(reason));
    } finally {
      setBusy(false);
    }
  }

  const titles = new Set(entries.map((entry) => entry.title));
  const left = examples.filter((example) => !titles.has(example.title));
  return (
    <div className="add" ref={box}>
      <button
        type="button"
        className="side-add"
        data-add
        aria-label="Add a course"
        title="Add a course"
        onClick={() => setOpen(!open)}
      >
        <PlusIcon />
      </button>
      {open ? (
        <div className="popover add-buttons" role="menu">
          <button
            type="button"
            role="menuitem"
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
          {left.length ? <hr /> : null}
          {left.map((example) => (
            <button
              key={example.name}
              type="button"
              role="menuitem"
              disabled={busy}
              title={example.description}
              onClick={() => add(() => libraryAddExample(example.name))}
            >
              {example.title}
            </button>
          ))}
          {refused ? <Problems title={refused.title} items={refused.diagnostics} /> : null}
          {failed ? <p className="error">{failed}</p> : null}
        </div>
      ) : null}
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
