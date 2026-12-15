// The app around the person's courses: Home between sessions, and the session itself full
// screen. Over either open a course's outline, the whole queue, the stats, or the command
// palette, which Cmd or Ctrl with K opens from anywhere. Escape closes what is open, and
// leaves a session for Home.

import { open as chooseFolder } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useMemo, useState } from "react";
import { explain, libraryAdd, planList, plansFolder, queueView, studyBy, studyStats } from "./api";
import { Session } from "./Session";
import type { CourseEntry, CourseStats, CourseView, PlanSummary, QueueView } from "./types";
import { Home } from "./views/Home";
import { type Command, Palette } from "./views/Palette";
import { CourseSheet, QueueSheet, Sheet } from "./views/Sheets";
import { StatsView } from "./views/StatsView";

type Over = { kind: "stats" } | { kind: "queue" } | { kind: "course"; id: string } | null;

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
  const [studying, setStudying] = useState(false);
  const [over, setOver] = useState<Over>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [queue, setQueue] = useState<QueueView | null>(null);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [stats, setStats] = useState<CourseStats[]>([]);
  const [planned, setPlanned] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);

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
    if (!studying) void reload();
  }, [studying, reload]);

  const start = useCallback(async () => {
    setOver(null);
    // How long the session will be: what the queue holds as it starts.
    const fresh = await queueView().catch(() => null);
    const topics = new Set((fresh?.items ?? []).map((item) => `${item.course} ${item.topic}`));
    setPlanned(fresh?.plan?.mode === "practice" ? (fresh?.items.length ?? 0) : topics.size);
    setStudying(true);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      // Escape closes what is open, or leaves a session, unless something took it.
      if (event.key === "Escape" && !event.defaultPrevented && !paletteOpen) {
        if (over) {
          event.preventDefault();
          setOver(null);
        } else if (studying) {
          event.preventDefault();
          setStudying(false);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [over, paletteOpen, studying]);

  const commands = useMemo<Command[]>(() => {
    const study = (id: string | null) => () =>
      studyBy(id).then(
        () => {
          changed();
          void start();
        },
        (reason) => setFailed(explain(reason)),
      );
    return [
      { id: "start", label: "Start", hint: "session", run: () => void start() },
      {
        id: "home",
        label: "Home",
        hint: "go",
        run: () => {
          setOver(null);
          setStudying(false);
        },
      },
      { id: "queue", label: "Up next", hint: "queue", run: () => setOver({ kind: "queue" }) },
      { id: "stats", label: "Stats", hint: "your numbers", run: () => setOver({ kind: "stats" }) },
      { id: "every", label: "Study every course", hint: "plan", run: study(null) },
      ...courses.map((course) => ({
        id: `only ${course.id}`,
        label: `Study only ${course.title}`,
        hint: "plan",
        run: study(`only/${course.id}`),
      })),
      ...courses.map((course) => ({
        id: `open ${course.id}`,
        label: `Open ${course.title}`,
        hint: "course",
        run: () => setOver({ kind: "course", id: course.id }),
      })),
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
  }, [changed, courses, onLibraryChanged, plans, start]);

  const course =
    over?.kind === "course" ? entries.find((entry) => entry.id === over.id || entry.root === over.id) : null;
  return (
    <div className="shell">
      {failed ? (
        <p className="banner" role="alert">
          {failed}
        </p>
      ) : null}
      {studying ? (
        <Session courses={courses} planned={planned} onLogged={onRefresh} onHome={() => setStudying(false)} />
      ) : (
        <Home
          courses={courses}
          entries={entries}
          queue={queue}
          plans={plans}
          stats={stats}
          onStart={() => void start()}
          onStats={() => setOver({ kind: "stats" })}
          onQueue={() => setOver({ kind: "queue" })}
          onCourse={(id) => setOver({ kind: "course", id })}
          onChanged={changed}
          onLibraryChanged={onLibraryChanged}
        />
      )}
      {over?.kind === "stats" ? (
        <Sheet title="Stats" onClose={() => setOver(null)}>
          <StatsView />
        </Sheet>
      ) : null}
      {over?.kind === "queue" ? <QueueSheet queue={queue} onClose={() => setOver(null)} onChanged={changed} /> : null}
      {course ? (
        <CourseSheet
          entry={course}
          course={courses.find((one) => one.id === course.id) ?? null}
          queue={queue}
          onClose={() => setOver(null)}
          onChanged={changed}
          onStudy={() => void start()}
          onLibraryChanged={onLibraryChanged}
        />
      ) : null}
      {paletteOpen ? <Palette commands={commands} onClose={() => setPaletteOpen(false)} /> : null}
    </div>
  );
}
