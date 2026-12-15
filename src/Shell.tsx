// The app around the person's courses: a sidebar of courses and their milestones beside the
// one selected, and a session over the whole window, which a course's Play starts. Search,
// from the sidebar or Cmd or Ctrl with K, finds any topic, milestone, course, or command.
// Escape leaves a session.

import { open as chooseFolder } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { courseStudy, explain, libraryAdd, queueView } from "./api";
import { Session } from "./Session";
import type { CourseEntry, CourseView, MilestoneView, QueueView } from "./types";
import { Course } from "./views/Course";
import { Pie } from "./views/icons";
import { type Command, Palette } from "./views/Palette";
import { Settings } from "./views/Settings";
import { Sidebar } from "./views/Sidebar";
import { StateIcon } from "./views/TopicList";

export function Shell({
  courses,
  entries,
  onRefresh,
  onLibraryChanged,
}: {
  courses: CourseView[];
  entries: CourseEntry[];
  /** Re-read the courses after an answer or a change to the plan. */
  onRefresh: () => Promise<void>;
  /** A course joined or left the library. */
  onLibraryChanged: () => void;
}) {
  const [studying, setStudying] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [milestone, setMilestone] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ topic: string; at: number } | null>(null);
  // Each course's milestones, for the sidebar.
  const [milestones, setMilestones] = useState<Map<string, MilestoneView[]>>(new Map());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [queue, setQueue] = useState<QueueView | null>(null);
  const [planned, setPlanned] = useState(0);
  const pageCommands = useRef<() => Command[]>(() => []);
  const setPageCommands = useCallback((get: () => Command[]) => {
    pageCommands.current = get;
  }, []);
  const [failed, setFailed] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setQueue(await queueView());
      const studies = await Promise.all(
        entries
          .filter((one) => one.open)
          .map(async (one) => [one.id, (await courseStudy(one.id).catch(() => null))?.milestones ?? []] as const),
      );
      setMilestones(new Map(studies));
      setFailed(null);
    } catch (reason) {
      setFailed(explain(reason));
    }
  }, [entries]);

  // Whatever changed the plan may have changed the courses' numbers too.
  const changed = useCallback(() => {
    void reload();
    void onRefresh();
  }, [onRefresh, reload]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only when a session starts or ends
  useEffect(() => {
    if (!studying) changed();
  }, [studying]);

  // The sidebar's milestones, as the library opens and changes.
  useEffect(() => {
    void reload();
  }, [reload]);

  const start = useCallback(async () => {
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
      if ((event.metaKey || event.ctrlKey) && /^[1-9]$/.test(event.key)) {
        const one = entries[Number(event.key) - 1];
        if (one) {
          event.preventDefault();
          setChosen(one.id || one.root);
          setSettings(false);
          setStudying(false);
        }
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key === ",") {
        event.preventDefault();
        setSettings(true);
        setStudying(false);
        return;
      }
      if (event.key === "Escape" && !event.defaultPrevented && !paletteOpen && studying) {
        event.preventDefault();
        setStudying(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entries, paletteOpen, studying]);

  const entry = entries.find((one) => one.id === chosen || one.root === chosen) ?? entries[0] ?? null;

  const go = useCallback((course: string, title: string | null = null) => {
    setChosen(course);
    setMilestone(title);
    setSettings(false);
    setStudying(false);
  }, []);

  // Everything search finds: what can be done here, then every topic, milestone, and course,
  // and the app's own commands.
  const commands = useMemo<Command[]>(() => {
    if (!paletteOpen) return [];
    const here = studying ? [] : pageCommands.current();
    const topics = courses.flatMap((course) =>
      course.topics.map((topic) => ({
        id: `topic ${course.id} ${topic.id}`,
        label: topic.title,
        hint: course.title,
        section: "Topics" as const,
        icon: <StateIcon state={topic.status} />,
        run: () => {
          go(course.id);
          setFocus({ topic: topic.id, at: Date.now() });
        },
      })),
    );
    const marks = entries.flatMap((one) =>
      (milestones.get(one.id) ?? []).map((mark) => ({
        id: `milestone ${one.id} ${mark.title}`,
        label: mark.title,
        hint: one.title,
        section: "Milestones" as const,
        icon: <span className="diamond small" aria-hidden="true" />,
        run: () => go(one.id || one.root, mark.title),
      })),
    );
    const places = entries.map((one, index) => {
      const topicsOf = courses.find((course) => course.id === one.id)?.topics ?? [];
      const learned = topicsOf.filter((topic) => topic.learnedAt != null).length;
      return {
        id: `course ${one.root}`,
        label: one.title,
        hint: `${learned} of ${topicsOf.length} learned`,
        section: "Courses" as const,
        icon: <Pie fraction={topicsOf.length ? learned / topicsOf.length : 0} />,
        keys: index < 9 ? `⌘${index + 1}` : undefined,
        run: () => go(one.id || one.root),
      };
    });
    const app: Command[] = [
      {
        id: "add",
        label: "Add a course folder…",
        hint: "library",
        section: "Commands",
        run: () =>
          void chooseFolder({ directory: true, title: "Add a course folder" }).then(async (folder) => {
            if (!folder) return;
            const added = await libraryAdd(folder);
            if (added.open) onLibraryChanged();
            else setFailed(`${added.title} has problems and was not added.`);
          }),
      },
      {
        id: "settings",
        label: "Settings",
        hint: "app",
        keys: "⌘,",
        section: "Commands",
        run: () => {
          setSettings(true);
          setStudying(false);
        },
      },
    ];
    return [...here, ...topics, ...marks, ...places, ...app];
  }, [courses, entries, go, milestones, onLibraryChanged, paletteOpen, studying]);

  const dueBy = new Map<string, number>();
  for (const item of queue?.items ?? []) {
    if (item.why !== "new") dueBy.set(item.course, (dueBy.get(item.course) ?? 0) + 1);
  }
  return (
    <div className={studying ? "window studying" : "window"}>
      {studying ? null : (
        <Sidebar
          chosen={settings ? null : (entry?.root ?? null)}
          onChoose={(id) => {
            setChosen(id);
            setMilestone(null);
            setSettings(false);
          }}
          milestones={milestones}
          milestone={milestone}
          onMilestone={(id, title) => {
            setChosen(id);
            setMilestone(title);
            setSettings(false);
          }}
          settings={settings}
          onSettings={() => setSettings(true)}
          onSearch={() => setPaletteOpen(true)}
          courses={courses}
          entries={entries}
          dueBy={dueBy}
          onLibraryChanged={onLibraryChanged}
        />
      )}
      <div className="main">
        {failed ? (
          <p className="banner" role="alert">
            {failed}
          </p>
        ) : null}
        {studying ? (
          <Session courses={courses} planned={planned} onLogged={onRefresh} onHome={() => setStudying(false)} />
        ) : settings ? (
          <Settings onLibraryChanged={onLibraryChanged} />
        ) : entry ? (
          <Course
            key={entry.root}
            entry={entry}
            course={courses.find((one) => one.id === entry.id) ?? null}
            onChanged={changed}
            onStudy={() => void start()}
            onLibraryChanged={() => {
              setChosen(null);
              onLibraryChanged();
            }}
            onCommands={setPageCommands}
            focus={focus}
            milestone={milestone}
            onMilestone={setMilestone}
          />
        ) : (
          <div className="pane">
            <header className="toolbar" data-tauri-drag-region />
            <div className="pane-body">
              <p className="empty">Add a course to start.</p>
            </div>
          </div>
        )}
      </div>
      {paletteOpen ? <Palette commands={commands} onClose={() => setPaletteOpen(false)} /> : null}
    </div>
  );
}
