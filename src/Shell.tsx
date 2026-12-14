// The app around the person's courses: Home between sessions, the session itself full
// screen, and two things that open over either: the stats, and the command palette, which
// Cmd or Ctrl with K opens from anywhere. Escape leaves a session for Home.

import { open as chooseFolder } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useMemo, useState } from "react";
import { explain, libraryAdd, planList, plansFolder, queueView, studyBy, studyStats } from "./api";
import { Session } from "./Session";
import { modifierLabel } from "./text";
import type { CourseEntry, CourseStats, CourseView, PlanSummary, QueueView } from "./types";
import { Home } from "./views/Home";
import { type Command, Palette } from "./views/Palette";
import { StatsView } from "./views/StatsView";

type Mode = "home" | "session";

export function Shell({
  courses,
  entries,
  onRefresh,
  onLibraryChanged,
}: {
  courses: CourseView[];
  entries: CourseEntry[];
  /** Re-read the courses after an answer or a change to the queue. */
  onRefresh: () => Promise<void>;
  /** A course joined or left the library. */
  onLibraryChanged: () => void;
}) {
  const [mode, setMode] = useState<Mode>("home");
  const [statsOpen, setStatsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [queue, setQueue] = useState<QueueView | null>(null);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [stats, setStats] = useState<CourseStats[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const mod = modifierLabel();

  const reload = useCallback(async () => {
    try {
      const [nextQueue, nextPlans, nextStats] = await Promise.all([queueView(), planList(), studyStats(30)]);
      setQueue(nextQueue);
      setPlans(nextPlans);
      setStats(nextStats);
      setFailed(null);
    } catch (reason) {
      setFailed(explain(reason));
    }
  }, []);

  // Whatever changed the queue may have changed the courses' numbers too.
  const changed = useCallback(() => {
    void reload();
    void onRefresh();
  }, [onRefresh, reload]);

  // Home shows the queue as it stands, after a session too.
  useEffect(() => {
    if (mode === "home") void reload();
  }, [mode, reload]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      // Escape leaves a session, unless something on the card took it.
      if (event.key === "Escape" && !event.defaultPrevented && !paletteOpen) {
        if (statsOpen) {
          event.preventDefault();
          setStatsOpen(false);
        } else if (mode === "session") {
          event.preventDefault();
          setMode("home");
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, paletteOpen, statsOpen]);

  const commands = useMemo<Command[]>(() => {
    const study = (id: string | null) => () =>
      studyBy(id).then(
        () => {
          changed();
          setMode("session");
        },
        (reason) => setFailed(explain(reason)),
      );
    const list: Command[] = [
      { id: "start", label: "Start", hint: "session", run: () => setMode("session") },
      { id: "home", label: "Home", hint: "go", run: () => setMode("home") },
      { id: "stats", label: "Stats", hint: "open", run: () => setStatsOpen(true) },
      { id: "every", label: "Study every course", hint: "plan", run: study(null) },
      ...plans
        .filter((plan) => !plan.broken)
        .map((plan) => ({
          id: `plan ${plan.id}`,
          label: `Study by ${plan.title}`,
          hint: plan.course ? `plan · ${plan.course}` : "plan",
          run: study(plan.id),
        })),
      ...courses.flatMap((course) =>
        course.topics
          .filter((topic) => topic.status !== "locked")
          .map((topic) => ({
            id: `topic ${course.id} ${topic.id}`,
            label: `Practise ${topic.title}`,
            hint: courses.length > 1 ? `topic · ${course.title}` : "topic",
            run: study(`topic/${course.id}/${topic.id}`),
          })),
      ),
      {
        id: "add",
        label: "Add a course folder…",
        hint: "library",
        run: () =>
          void chooseFolder({ directory: true, title: "Add a course folder" }).then(async (folder) => {
            if (!folder) return;
            const entry = await libraryAdd(folder);
            if (entry.open) onLibraryChanged();
            else setFailed(`${entry.title} has problems and was not added. Add it from Home to see them.`);
          }),
      },
      {
        id: "plans",
        label: "Open the plans folder",
        hint: "files",
        run: () => void plansFolder().then(revealItemInDir),
      },
    ];
    return list;
  }, [changed, courses, onLibraryChanged, plans]);

  const plan = queue?.plan ?? null;
  return (
    <div className="shell">
      {failed ? (
        <p className="banner" role="alert">
          {failed}
        </p>
      ) : null}
      {mode === "home" ? (
        <Home
          courses={courses}
          entries={entries}
          queue={queue}
          plans={plans}
          stats={stats}
          onStart={() => setMode("session")}
          onStats={() => setStatsOpen(true)}
          onChanged={changed}
          onLibraryChanged={onLibraryChanged}
        />
      ) : (
        <>
          <div className="study-strip">
            <button type="button" className="text" data-home onClick={() => setMode("home")}>
              ← Home <kbd>esc</kbd>
            </button>
            <span className="label">{plan ? plan.title : "Every course"}</span>
            <span className="label hint">{mod}K for commands</span>
          </div>
          <Session courses={courses} onLogged={onRefresh} />
        </>
      )}
      {statsOpen ? (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Stats">
          <button type="button" className="text sheet-close" onClick={() => setStatsOpen(false)}>
            Close <kbd>esc</kbd>
          </button>
          <StatsView />
        </div>
      ) : null}
      {paletteOpen ? <Palette commands={commands} onClose={() => setPaletteOpen(false)} /> : null}
    </div>
  );
}
