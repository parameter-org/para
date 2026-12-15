// A course as the learner's plan for it: where it stands and its progress, its milestones,
// and its topics as a list or a prerequisite map. Up next is in the learner's order, set by
// priority and by dragging. A milestone opens to a page of its own, its topics, to which more
// are added. A selected topic opens its detail beside the list. Every action is a command
// with a key, listed in the command palette.

import { open as openFile, save as saveFile } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  courseStudy,
  explain,
  libraryRemove,
  loadMilestones,
  saveMilestone,
  setCourseSettings,
  setMilestones,
  setTopicChoice,
  setTopicOrder,
  studyBy,
  topicHistory,
} from "../api";
import type {
  CourseEntry,
  CourseSettings,
  CourseStudyView,
  CourseView,
  Milestone,
  MilestoneView,
  Target,
  TopicCard,
  TopicChoice,
  TopicHistory,
} from "../types";
import { PrereqMap, RetentionCurve } from "./charts";
import { Pie } from "./icons";
import type { Command } from "./Palette";
import { ProgressView } from "./ProgressView";
import { endOfDay, milestoneProgress, project, type Standing, shortDate } from "./progress";
import { Select } from "./Select";
import { Problems } from "./Sidebar";
import { until } from "./shared";
import { type Drop, GROUP_BY, type GroupBy, label, PRIORITY_NAME, PriorityIcon, TopicList } from "./TopicList";

type View = "list" | "map";
const VIEWS: View[] = ["list", "map"];
const VIEW_NAME: Record<View, string> = { list: "List", map: "Map" };
const STANDING: Record<Standing, string> = {
  done: "Done",
  "on-track": "On track",
  "at-risk": "At risk",
  "off-track": "Off track",
  unknown: "No pace yet",
};

export function Course({
  entry,
  course,
  onChanged,
  onStudy,
  onLibraryChanged,
  onCommands,
  milestone,
  onMilestone,
  focus,
}: {
  entry: CourseEntry;
  /** A topic to select and open, as search asks: its name, and when it was asked for. */
  focus: { topic: string; at: number } | null;
  /** The milestone open, by its title, or null for the course itself. */
  milestone: string | null;
  onMilestone: (title: string | null) => void;
  course: CourseView | null;
  onChanged: () => void;
  /** Start a session, after the plan changed. */
  onStudy: () => void;
  onLibraryChanged: () => void;
  /** How the palette gets this page's commands. */
  onCommands: (get: () => Command[]) => void;
}) {
  const [study, setStudy] = useState<CourseStudyView | null>(null);
  const [view, setView] = useState<View>("list");
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState(false);
  const [goal, setGoal] = useState<{ index: number | null } | null>(null);
  const [editing, setEditing] = useState(false);
  // Topics picked for something done to several at once, and the last one picked, where a range starts.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [now] = useState(() => Date.now() / 1000);

  const id = entry.id;
  useEffect(() => {
    courseStudy(id).then(setStudy, (reason) => setFailed(explain(reason)));
  }, [id]);
  // A topic found in search: selected, its detail open, and in view.
  useEffect(() => {
    if (!focus) return;
    setSelected(focus.topic);
    setDetail(true);
    setView("list");
    requestAnimationFrame(() =>
      document.querySelector(`[data-topic="${CSS.escape(focus.topic)}"]`)?.scrollIntoView({ block: "center" }),
    );
  }, [focus]);

  const topics = course?.topics ?? [];
  const byId = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics]);
  const choice = useCallback(
    (topic: string): TopicChoice => study?.topics[topic] ?? { state: null, priority: null, note: "" },
    [study],
  );
  const isLater = useCallback((topic: string) => choice(topic).state === "later", [choice]);
  const priorityOf = useCallback((topic: string) => choice(topic).priority ?? 4, [choice]);

  // Up next: what is still to be taught, locked or not, in the learner's order, exactly as they
  // set it. What you know comes first, as it is checked before anything new is taught. The
  // scheduler teaches what a topic needs before it, so a locked topic can be ranked anywhere.
  const upNext = useMemo(() => {
    const ranked = study?.ranked ?? topics.map((topic) => topic.id);
    const order = new Map(ranked.map((topic, index) => [topic, index]));
    const known = (topic: TopicCard) => (study?.topics[topic.id]?.state === "known" ? 0 : 1);
    return topics
      .filter((topic) => !isLater(topic.id) && (topic.status === "new" || topic.status === "locked"))
      .sort((left, right) => known(left) - known(right) || (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0));
  }, [isLater, study, topics]);
  const [groupBy, setGroupBy] = useState<GroupBy>(
    () => (localStorage.getItem("para.groupBy") as GroupBy | null) ?? "status",
  );
  const chooseGroup = (value: GroupBy) => {
    setGroupBy(value);
    localStorage.setItem("para.groupBy", value);
  };

  const inScope = topics.filter((topic) => !isLater(topic.id));
  const learned = inScope.filter((topic) => topic.learnedAt != null);
  // Each topic's retention target: the course's, raised by its priority.
  const courseTarget = study?.retention ?? study?.learnerRetention ?? 0.9;
  const targetOf = (topic: string) => study?.targets[topic] ?? courseTarget;
  const slipping = learned.filter((topic) => (topic.recall ?? 0) < targetOf(topic.id)).length;
  const finish = project(topics, inScope.length - learned.length, now, study?.newPerDay ?? null);
  const milestones = study?.milestones ?? [];

  // Changes to the study file. Each returns the file as it now is.
  const changed = (next: CourseStudyView) => {
    setStudy(next);
    onChanged();
  };
  const fail = (reason: unknown) => setFailed(explain(reason));
  const setChoice = (topic: string, change: Partial<TopicChoice>) =>
    setTopicChoice(id, topic, { ...choice(topic), ...change }).then(changed, fail);
  const toggleLater = (topic: string) => setChoice(topic, { state: isLater(topic) ? null : "later" });
  const isKnown = (topic: string) => choice(topic).state === "known";
  const toggleKnown = (topic: string) => setChoice(topic, { state: isKnown(topic) ? null : "known" });
  const setPriority = (topic: string, priority: number) =>
    setChoice(topic, { priority: priority === 4 ? null : priority });
  const practise = (topic: string) =>
    studyBy(`topic/${id}/${topic}`).then(() => {
      onChanged();
      onStudy();
    }, fail);
  const playCourse = () =>
    studyBy(`only/${id}`).then(() => {
      onChanged();
      onStudy();
    }, fail);
  const saveMilestones = (list: Milestone[]) => setMilestones(id, list).then(changed, fail);
  const open = milestone == null ? null : milestones.findIndex((one) => one.title === milestone);
  const opened = open != null && open >= 0 ? milestones[open] : null;
  // A milestone's topics, set: the file keeps them by name, in the author's order.
  const setMembers = (index: number, members: Set<string>) => {
    const list = milestones.map(plain);
    list[index] = { ...list[index], topics: topics.map((topic) => topic.id).filter((one) => members.has(one)) };
    return saveMilestones(list);
  };
  // Adding a topic adds what it needs and has not learned, since it cannot be learned without them.
  const addTo = (index: number, topic: string) => {
    const members = new Set(milestones[index].holds);
    const add = (one: string) => {
      if (members.has(one)) return;
      members.add(one);
      for (const need of byId.get(one)?.requires ?? []) if (byId.get(need)?.learnedAt == null) add(need);
    };
    add(topic);
    return setMembers(index, members);
  };
  const removeFrom = (index: number, topic: string) => removeManyFrom(index, [topic]);
  const addManyTo = (index: number, many: string[]) => {
    const members = new Set(milestones[index].holds);
    const add = (one: string) => {
      if (members.has(one)) return;
      members.add(one);
      for (const need of byId.get(one)?.requires ?? []) if (byId.get(need)?.learnedAt == null) add(need);
    };
    for (const one of many) add(one);
    return setMembers(index, members);
  };
  const removeManyFrom = (index: number, many: string[]) => {
    const members = new Set(milestones[index].holds);
    for (const one of many) members.delete(one);
    return setMembers(index, members);
  };

  const pick = (ids: string[], how: "toggle" | "range" | "add") => {
    // Each builds on the picks as they now are, so quick clicks in a row all count.
    const from = anchor.current;
    setPicked((before) => {
      const next = new Set(before);
      if (how === "add") for (const one of ids) next.add(one);
      else if (how === "toggle") {
        for (const one of ids) {
          if (next.has(one)) next.delete(one);
          else next.add(one);
        }
      } else {
        // From the last one picked to this one, in the order on screen.
        const shown = [...document.querySelectorAll<HTMLElement>(".topic-list [data-topic]")].map(
          (element) => element.dataset.topic ?? "",
        );
        const to = shown.indexOf(ids[0]);
        const start = from ? shown.indexOf(from) : to;
        const [low, high] = start < to ? [start, to] : [to, start];
        for (const one of shown.slice(Math.max(0, low), high + 1)) next.add(one);
      }
      return next;
    });
    anchor.current = ids[ids.length - 1] ?? anchor.current;
  };
  const pickedList = () => topics.map((topic) => topic.id).filter((one) => picked.has(one));
  // Things done to every picked topic at once.
  const forPicked = async (change: (topic: string) => Partial<TopicChoice>) => {
    try {
      let last: CourseStudyView | null = null;
      for (const one of pickedList()) last = await setTopicChoice(id, one, { ...choice(one), ...change(one) });
      if (last) changed(last);
    } catch (reason) {
      fail(reason);
    }
  };
  const loadMilestone = () =>
    void openFile({ title: "Load a milestone", filters: [{ name: "Milestone", extensions: ["toml"] }] }).then(
      (path) => {
        if (typeof path === "string") loadMilestones(id, path).then(changed, fail);
      },
    );
  const shareMilestone = (title: string) =>
    void saveFile({
      title: "Share a milestone",
      defaultPath: `${title.replace(/[^\w -]+/g, "").trim() || "milestone"}.toml`,
      filters: [{ name: "Milestone", extensions: ["toml"] }],
    }).then((path) => {
      if (path) saveMilestone(id, title, path).catch(fail);
    });

  // A topic moved: before another, or to the end, and into a priority. The order is the
  // learner's within each priority, so a topic moved among others of another priority takes theirs.
  const move = async (moving: string, before: string | null, priority?: number) => {
    const ranked = (study?.ranked ?? topics.map((topic) => topic.id)).filter((one) => one !== moving);
    const into = priority ?? (before ? priorityOf(before) : priorityOf(moving));
    let at = before == null ? -1 : ranked.indexOf(before);
    if (at < 0) {
      // To the end of its priority: after the last topic that has it.
      const lastOf = ranked.reduce((last, one, index) => (priorityOf(one) === into ? index : last), -1);
      at = lastOf + 1;
    }
    ranked.splice(at, 0, moving);
    try {
      if (into !== priorityOf(moving)) {
        await setTopicChoice(id, moving, { ...choice(moving), priority: into === 4 ? null : into });
      }
      changed(await setTopicOrder(id, ranked));
    } catch (reason) {
      fail(reason);
    }
  };
  const moved = (topic: string, drop: Drop) => {
    if (groupBy === "priority") void move(topic, drop.before, Number(drop.group));
    else void move(topic, drop.before ?? null);
  };
  const nudge = (topic: string, by: -1 | 1) => {
    const next = upNext.map((one) => one.id);
    const at = next.indexOf(topic);
    if (at < 0) return;
    const target = at + by;
    if (target < 0 || target >= next.length) return;
    void move(topic, by < 0 ? next[target] : (next[target + 1] ?? null));
  };

  // The page's commands, each with its key.
  const current = selected ? byId.get(selected) : null;
  const commands = (): Command[] => {
    const list: Command[] = [
      { id: "play", label: `Play ${entry.title}`, hint: "course", keys: "P", run: () => void playCourse() },
      {
        id: "goal",
        label: picked.size ? `New milestone from ${picked.size} picked` : "New milestone",
        hint: "milestone",
        keys: "G",
        run: () => setGoal({ index: null }),
      },
      { id: "load milestone", label: "Load a milestone…", hint: "from a file", run: loadMilestone },
      ...(opened
        ? [{ id: "share", label: `Share ${opened.title}…`, hint: "to a file", run: () => shareMilestone(opened.title) }]
        : []),
      {
        id: "course settings",
        label: `${entry.title} settings`,
        hint: "course",
        keys: "⌘;",
        run: () => setEditing(true),
      },
      ...VIEWS.map((one) => ({
        id: `view ${one}`,
        label: `Show ${VIEW_NAME[one]}`,
        hint: "view",
        keys: "V",
        run: () => setView(one),
      })),
    ];
    if (current) {
      const name = current.title;
      list.unshift(
        { id: "practise", label: `Practise ${name}`, hint: "topic", keys: "↵", run: () => void practise(current.id) },
        ...[1, 2, 3, 4].map((priority) => ({
          id: `priority ${priority}`,
          label: `Priority ${priority}`,
          hint: name,
          keys: String(priority),
          run: () => void setPriority(current.id, priority),
        })),
        {
          id: "later",
          label: isLater(current.id) ? `Bring back ${name}` : `Later: ${name}`,
          hint: "topic",
          keys: "L",
          run: () => void toggleLater(current.id),
        },
        {
          id: "known",
          label: isKnown(current.id) ? `Teach ${name} after all` : `Already know ${name}`,
          hint: "topic",
          keys: "⇧K",
          run: () => void toggleKnown(current.id),
        },
        ...milestones.map((one, index) =>
          one.holds.includes(current.id)
            ? {
                id: `out ${one.title}`,
                label: `Remove ${name} from ${one.title}`,
                hint: "milestone",
                run: () => void removeFrom(index, current.id),
              }
            : {
                id: `in ${one.title}`,
                label: `Add ${name} to ${one.title}`,
                hint: "milestone",
                run: () => void addTo(index, current.id),
              },
        ),
        { id: "up", label: "Move up", hint: name, keys: "⌥↑", run: () => nudge(current.id, -1) },
        { id: "down", label: "Move down", hint: name, keys: "⌥↓", run: () => nudge(current.id, 1) },
        {
          id: "detail",
          label: detail ? "Close detail" : "Open detail",
          hint: name,
          keys: "Space",
          run: () => setDetail(!detail),
        },
      );
    }
    return list.map((command) => ({ section: "Here" as const, ...command }));
  };
  // The palette asks for the commands as it opens, so they are always this render's.
  const latest = useRef(commands);
  latest.current = commands;
  useEffect(() => {
    onCommands(() => latest.current());
    return () => onCommands(() => []);
  }, [onCommands]);

  // The keys, while nothing is being typed and no dialog is open.
  const keyed = useRef<(event: KeyboardEvent) => void>(() => {});
  keyed.current = (event: KeyboardEvent) => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (event.defaultPrevented || event.metaKey || event.ctrlKey) return;
    if (target?.closest("input, textarea, select, [contenteditable], [role=dialog], .card")) return;
    // The topics in the order they are on screen.
    const flat = [...document.querySelectorAll<HTMLElement>(".topic-list [data-topic]")].map(
      (element) => element.dataset.topic ?? "",
    );
    const index = selected ? flat.indexOf(selected) : -1;
    const select = (at: number) => {
      const topic = flat[Math.max(0, Math.min(flat.length - 1, at))];
      if (topic) {
        setSelected(topic);
        document.querySelector(`[data-topic="${CSS.escape(topic)}"]`)?.scrollIntoView({ block: "nearest" });
      }
    };
    const key = event.key;
    let handled = true;
    if (event.altKey && key === "ArrowUp" && selected) nudge(selected, -1);
    else if (event.altKey && key === "ArrowDown" && selected) nudge(selected, 1);
    else if (key === "ArrowDown" || key === "j") select(index + 1);
    else if (key === "ArrowUp" || key === "k") select(index < 0 ? 0 : index - 1);
    else if (key === "Enter" && selected) void practise(selected);
    else if (key === " " && selected) setDetail(!detail);
    else if (["1", "2", "3", "4"].includes(key) && selected) void setPriority(selected, Number(key));
    else if (key === "l" && selected) void toggleLater(selected);
    else if (key === "K" && event.shiftKey && selected) void toggleKnown(selected);
    else if (key === "p") void playCourse();
    else if (key === "g") setGoal({ index: null });
    else if (key === "v") setView(VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length]);
    else if (key === "x" && selected) pick([selected], "toggle");
    else if (key === "Escape" && editing) setEditing(false);
    else if (key === "Escape" && picked.size) setPicked(new Set());
    else if (key === "Escape" && detail) setDetail(false);
    else if (key === "Escape" && milestone != null) onMilestone(null);
    else handled = false;
    if (handled) event.preventDefault();
  };
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keyed.current(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  return (
    <div className={detail && current ? "pane with-detail" : "pane"}>
      <header className="toolbar" data-tauri-drag-region>
        <CourseMenu
          onSettings={() => setEditing(true)}
          onLoad={loadMilestone}
          onReveal={() => revealItemInDir(entry.root)}
          onRemove={() => libraryRemove(entry.id, entry.root).then(onLibraryChanged, fail)}
        />
        {entry.open ? (
          <button type="button" className="btn primary" data-study onClick={() => void playCourse()}>
            ▶ Play
          </button>
        ) : null}
      </header>

      <div className="course-split">
        {editing && study ? (
          <div className="pane-body settings">
            <CourseSettingsPage
              entry={entry}
              study={study}
              onBack={() => setEditing(false)}
              onSave={(settings) => setCourseSettings(id, settings).then(changed, fail)}
              onLoad={loadMilestone}
              onReveal={() => revealItemInDir(entry.root)}
              onRemove={() => libraryRemove(entry.id, entry.root).then(onLibraryChanged, fail)}
            />
          </div>
        ) : (
          <div className="pane-body">
            {opened && open != null ? (
              <MilestonePage
                course={entry.title}
                milestone={opened}
                topics={topics}
                now={now}
                fallback={study?.newPerDay ?? null}
                onBack={() => onMilestone(null)}
                onEdit={() => setGoal({ index: open })}
                onShare={() => shareMilestone(opened.title)}
              />
            ) : (
              <>
                <h1 className="pane-title">
                  <span className="pane-icon">
                    <Pie fraction={inScope.length ? learned.length / inScope.length : 0} />
                  </span>
                  {entry.title}
                </h1>
                {entry.open ? (
                  <p className="pane-sub" data-summary>
                    {learned.length} of {inScope.length} learned
                    {slipping ? ` · ${slipping} below target` : ""}
                    {finish.done ? " · done" : finish.at ? ` · ~ ${shortDate(finish.at)} at your pace` : ""}
                  </p>
                ) : (
                  <Problems title="Problems" items={entry.diagnostics} />
                )}
              </>
            )}
            {failed ? (
              <p className="error" role="alert">
                {failed}
              </p>
            ) : null}
            {study?.problem ? <p className="error">{study.problem}</p> : null}

            {goal ? (
              <MilestoneForm
                initial={goal.index == null ? null : milestones[goal.index]}
                onCancel={() => setGoal(null)}
                onDelete={
                  goal.index == null
                    ? undefined
                    : () => {
                        void saveMilestones(milestones.filter((_, index) => index !== goal.index).map(plain));
                        setGoal(null);
                        onMilestone(null);
                      }
                }
                onSave={(next) => {
                  const list = milestones.map(plain);
                  // A new milestone holds the topics picked, or the one selected, and what they need.
                  const chosen = picked.size ? pickedList() : selected ? [selected] : [];
                  const members = new Set<string>();
                  const add = (one: string) => {
                    if (members.has(one)) return;
                    members.add(one);
                    for (const need of byId.get(one)?.requires ?? []) if (byId.get(need)?.learnedAt == null) add(need);
                  };
                  for (const one of chosen) add(one);
                  const holds = topics.map((topic) => topic.id).filter((one) => members.has(one));
                  if (goal.index == null) {
                    list.push({ ...next, topics: holds });
                    setPicked(new Set());
                  } else list[goal.index] = { ...next, topics: list[goal.index].topics };
                  list.sort((left, right) => left.by.localeCompare(right.by));
                  void saveMilestones(list);
                  setGoal(null);
                  // A new milestone opens, to have topics added to it.
                  onMilestone(next.title);
                }}
              />
            ) : null}

            {opened ? null : (
              <ProgressView topics={inScope} targetOf={targetOf} now={now} finish={finish} milestones={milestones} />
            )}

            <div className="tabs" role="tablist">
              {VIEWS.map((one) => (
                <button
                  key={one}
                  type="button"
                  role="tab"
                  aria-selected={view === one}
                  className={view === one ? "on" : ""}
                  title="V cycles views"
                  onClick={() => setView(one)}
                >
                  {VIEW_NAME[one]}
                </button>
              ))}
              <span className="tabs-space" />
              {view === "list" ? (
                <span className="group-by">
                  <span>Group by</span>
                  <Select<GroupBy> label="Group by" value={groupBy} options={GROUP_BY} onChange={chooseGroup} />
                </span>
              ) : null}
            </div>

            {view === "list" ? (
              <TopicList
                course={id}
                topics={opened ? topics.filter((topic) => opened.holds.includes(topic.id)) : topics}
                groupBy={groupBy}
                upNext={opened ? upNext.filter((topic) => opened.holds.includes(topic.id)) : upNext}
                selected={selected}
                priorityOf={priorityOf}
                targetOf={targetOf}
                isLater={isLater}
                isKnown={isKnown}
                milestones={opened ? milestones.filter((one) => one !== opened) : milestones}
                onSelect={(topic) => {
                  setSelected(topic);
                  setDetail(true);
                }}
                onMove={moved}
                picked={picked}
                onPick={pick}
              />
            ) : null}
            {view === "map" ? (
              <PrereqMap
                topics={opened ? topics.filter((topic) => opened.holds.includes(topic.id)) : topics}
                later={new Set(topics.filter((topic) => isLater(topic.id)).map((topic) => topic.id))}
                selected={selected}
                onSelect={(topic) => {
                  setSelected(topic);
                  setDetail(true);
                }}
              />
            ) : null}
          </div>
        )}
        {picked.size && !editing ? (
          <PickedBar
            count={picked.size}
            milestones={milestones}
            inMilestone={open != null && open >= 0 ? open : null}
            onAddTo={(index) => {
              void addManyTo(index, pickedList());
              setPicked(new Set());
            }}
            onNewMilestone={() => setGoal({ index: null })}
            onRemoveFrom={(index) => {
              void removeManyFrom(index, pickedList());
              setPicked(new Set());
            }}
            onPriority={(priority) => void forPicked(() => ({ priority: priority === 4 ? null : priority }))}
            onLater={() => {
              void forPicked(() => ({ state: "later" }));
              setPicked(new Set());
            }}
            onKnown={() => {
              void forPicked(() => ({ state: "known" }));
              setPicked(new Set());
            }}
            onClear={() => setPicked(new Set())}
          />
        ) : null}
        {detail && current ? (
          <TopicDetail
            course={id}
            topic={current}
            topics={topics}
            choice={choice(current.id)}
            milestones={milestones}
            onAddTo={(index) => void addTo(index, current.id)}
            onRemoveFrom={(index) => void removeFrom(index, current.id)}
            onOpenMilestone={onMilestone}
            onClose={() => setDetail(false)}
            onSelect={setSelected}
            onPractise={() => void practise(current.id)}
            onLater={() => void toggleLater(current.id)}
            onKnown={() => void toggleKnown(current.id)}
            onPriority={(priority) => void setPriority(current.id, priority)}
            onNote={(note) => void setChoice(current.id, { note })}
          />
        ) : null}
      </div>
    </div>
  );
}

/** The four priorities, as the menus offer them, with the key that sets each. */
const PRIORITIES = [1, 2, 3, 4].map((one) => ({
  value: one,
  label: `${PRIORITY_NAME[one]}`,
  icon: <PriorityIcon priority={one} />,
}));

/** A milestone as the file keeps it, without what the page adds. */
function plain(milestone: MilestoneView): Milestone {
  return {
    title: milestone.title,
    topics: milestone.topics,
    by: milestone.by,
    target: milestone.target,
    recall: milestone.target === "ready" ? (milestone.recall ?? 0.95) : null,
  };
}

function perWeek(value: number): string {
  return value >= 10 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, "");
}

/** A milestone's own page: where it stands, the pace it needs, and adding topics to it. Its
 *  topics are listed below, as the course's are. */
function MilestonePage({
  course,
  milestone,
  topics,
  now,
  fallback,
  onBack,
  onEdit,
  onShare,
}: {
  course: string;
  milestone: MilestoneView;
  topics: TopicCard[];
  now: number;
  fallback: number | null;
  onBack: () => void;
  onEdit: () => void;
  onShare: () => void;
}) {
  const progress = milestoneProgress(milestone, topics, now, fallback);
  const fraction = progress.total ? progress.learned / progress.total : 0;
  return (
    <div className="milestone-page">
      <nav className="crumbs page-crumbs">
        <button type="button" className="crumb" onClick={onBack}>
          {course}
        </button>
        <span>{milestone.title}</span>
      </nav>
      <h1 className="pane-title">
        <span className="pane-icon">
          <span className="diamond big" aria-hidden="true" />
        </span>
        {milestone.title}
      </h1>
      <p className="pane-sub">
        {shortDate(endOfDay(milestone.by))} ·{" "}
        {milestone.target === "ready"
          ? `ready at ${Math.round((milestone.recall ?? 0.95) * 100)}%`
          : milestone.target === "covered"
            ? "covered"
            : "learned"}
        {progress.total ? (
          <>
            {" · "}
            <span className={`standing-text standing-${progress.standing}`}>{STANDING[progress.standing]}</span>
          </>
        ) : null}
      </p>
      <dl className="figures milestone-figures">
        <div className="figure">
          <dt>Progress</dt>
          <dd>{Math.round(fraction * 100)}%</dd>
        </div>
        <div className="figure">
          <dt>Learned</dt>
          <dd>
            {progress.learned}
            <small> of {progress.total}</small>
          </dd>
        </div>
        {progress.ready != null ? (
          <div className="figure">
            <dt>Ready on the day</dt>
            <dd>
              {progress.ready}
              <small> of {progress.total}</small>
            </dd>
          </div>
        ) : null}
        <div className="figure">
          <dt>Days left</dt>
          <dd>{progress.daysLeft}</dd>
        </div>
        <div className="figure">
          <dt>Needs</dt>
          <dd>
            {progress.standing === "done" ? "–" : perWeek(progress.needsPerWeek)}
            {progress.standing === "done" ? null : <small> a week</small>}
          </dd>
        </div>
        <div className="figure">
          <dt>At your pace</dt>
          <dd>{progress.projection.at ? shortDate(progress.projection.at) : "–"}</dd>
        </div>
      </dl>
      <div className="milestone-actions">
        <button type="button" className="btn" onClick={onEdit}>
          Edit
        </button>
        <button type="button" className="btn" onClick={onShare}>
          Share…
        </button>
      </div>
      {!milestone.holds.length ? (
        <p className="section-empty">
          No topics yet. In the course, pick topics, then Add to milestone. What each needs comes with it.
        </p>
      ) : null}
    </div>
  );
}

/** Making or changing a milestone: its name, its date, and what must be true by it. Its
 *  topics are added on its page. */
function MilestoneForm({
  initial,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: MilestoneView | null;
  onSave: (milestone: Milestone) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const inWeeks = new Date(Date.now() + 28 * 86_400_000);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [by, setBy] = useState(
    initial?.by ??
      `${inWeeks.getFullYear()}-${String(inWeeks.getMonth() + 1).padStart(2, "0")}-${String(inWeeks.getDate()).padStart(2, "0")}`,
  );
  const [target, setTarget] = useState<Target>(initial?.target ?? "learned");
  const [recall, setRecall] = useState(initial?.recall ?? 0.95);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      className="milestone-form"
      role="dialog"
      aria-label="Milestone"
      onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim() || !by) return;
        onSave({ title: title.trim(), by, target, recall: target === "ready" ? recall : null, topics: [] });
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="form-row">
        <input
          ref={field}
          className="form-title"
          placeholder="Midterm, Week 6, the trip…"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <div className="form-row">
        <label>
          By
          <input type="date" value={by} onChange={(event) => setBy(event.target.value)} />
        </label>
        <span className="form-field">
          Target
          <Select<Target>
            label="Target"
            value={target}
            options={[
              { value: "learned", label: "Learned" },
              { value: "covered", label: "Covered" },
              { value: "ready", label: "Ready" },
            ]}
            onChange={setTarget}
          />
        </span>
        {target === "ready" ? (
          <span className="form-field">
            at
            <Select<number>
              label="Recall on the day"
              value={recall}
              options={[0.9, 0.93, 0.95, 0.97, 0.99].map((one) => ({ value: one, label: `${Math.round(one * 100)}%` }))}
              onChange={setRecall}
            />
          </span>
        ) : null}
      </div>
      <div className="form-actions">
        {onDelete ? (
          <button type="button" className="btn danger-text" onClick={onDelete}>
            Delete
          </button>
        ) : null}
        <span className="spacer" />
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn primary" disabled={!title.trim() || !by}>
          {initial ? "Save" : "Create"}
        </button>
      </div>
    </form>
  );
}

function TopicDetail({
  course,
  topic,
  topics,
  choice,
  milestones,
  onAddTo,
  onRemoveFrom,
  onOpenMilestone,
  onClose,
  onSelect,
  onPractise,
  onLater,
  onKnown,
  onPriority,
  onNote,
}: {
  course: string;
  topic: TopicCard;
  topics: TopicCard[];
  choice: TopicChoice;
  milestones: MilestoneView[];
  onAddTo: (index: number) => void;
  onRemoveFrom: (index: number) => void;
  onOpenMilestone: (title: string) => void;
  onClose: () => void;
  onSelect: (topic: string) => void;
  onPractise: () => void;
  onLater: () => void;
  onKnown: () => void;
  onPriority: (priority: number) => void;
  onNote: (note: string) => void;
}) {
  const [history, setHistory] = useState<TopicHistory | null>(null);
  const [note, setNote] = useState(choice.note);
  useEffect(() => setNote(choice.note), [choice.note]);
  // Read again after an answer to it, which changes its curve.
  // biome-ignore lint/correctness/useExhaustiveDependencies: topic.answers is the signal to read again
  useEffect(() => {
    setHistory(null);
    topicHistory(course, topic.id).then(setHistory, () => setHistory(null));
  }, [course, topic.id, topic.answers]);
  const title = (id: string) => topics.find((one) => one.id === id)?.title ?? id;
  const unlocks = topics.filter((one) => one.requires.includes(topic.id));
  const answers = history?.answers ?? [];
  const right = answers.filter((answer) => answer.recalled).length;
  const priority = choice.priority ?? 4;
  return (
    <aside className="detail" aria-label={topic.title}>
      <header className="detail-head">
        <h2>{topic.title}</h2>
        <MoreMenu
          label="More"
          items={[
            { label: choice.state === "later" ? "Bring back" : "Set aside for later", keys: "L", run: onLater },
            ...(topic.learnedAt == null
              ? [
                  {
                    label: choice.state === "known" ? "Teach it after all" : "I already know this",
                    keys: "⇧K",
                    run: onKnown,
                  },
                ]
              : []),
          ]}
        />
        <button type="button" className="btn icon" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      {topic.group ? (
        <p className="crumbs">
          {topic.group.split("/").map((part, index, all) => (
            <span key={all.slice(0, index + 1).join("/")}>{label(part)}</span>
          ))}
        </p>
      ) : null}
      <p className="detail-sub">
        {choice.state === "later"
          ? "Later"
          : choice.state === "known" && topic.learnedAt == null
            ? "Checking: its questions, without the lesson"
            : STATE[topic.status]}
      </p>
      <div className="detail-actions">
        <button type="button" className="btn primary" onClick={onPractise} disabled={topic.status === "locked"}>
          Practise <kbd>↵</kbd>
        </button>
      </div>
      <div className="detail-field">
        <span>Priority</span>
        <Select<number> label="Priority" value={priority} options={PRIORITIES} onChange={onPriority} />
      </div>

      <h3>Retention</h3>
      {history ? <RetentionCurve history={history} /> : <p className="chart-empty">…</p>}
      <dl className="numbers">
        <div>
          <dt>Recall now</dt>
          <dd>{topic.recall != null ? `${Math.round(topic.recall * 100)}%` : "–"}</dd>
        </div>
        <div>
          <dt>Answers</dt>
          <dd>{answers.length ? `${right}/${answers.length}` : "–"}</dd>
        </div>
        <div>
          <dt>Stability</dt>
          <dd>{history?.stability != null ? `${until(history.stability)}` : "–"}</dd>
        </div>
        <div>
          <dt>Next review</dt>
          <dd>{topic.dueInDays != null ? (topic.dueInDays <= 0 ? "Now" : `in ${until(topic.dueInDays)}`) : "–"}</dd>
        </div>
      </dl>

      {topic.requires.length ? (
        <>
          <h3>Needs</h3>
          <ul className="links">
            {topic.requires.map((need) => (
              <li key={need}>
                <button type="button" className="link" onClick={() => onSelect(need)}>
                  {title(need)}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {unlocks.length ? (
        <>
          <h3>Unlocks</h3>
          <ul className="links">
            {unlocks.map((one) => (
              <li key={one.id}>
                <button type="button" className="link" onClick={() => onSelect(one.id)}>
                  {one.title}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {milestones.length ? (
        <>
          <h3>Milestones</h3>
          <div className="milestone-chips">
            {milestones.map((one, index) =>
              one.holds.includes(topic.id) ? (
                <span key={one.title} className="chip milestone-chip">
                  <button type="button" className="chip-open" onClick={() => onOpenMilestone(one.title)}>
                    <span className="diamond small" aria-hidden="true" />
                    {one.title}
                  </button>
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remove from ${one.title}`}
                    onClick={() => onRemoveFrom(index)}
                  >
                    ×
                  </button>
                </span>
              ) : null,
            )}
            {milestones.some((one) => !one.holds.includes(topic.id)) ? (
              <Select<number | null>
                label="Add to milestone"
                value={null}
                options={[
                  { value: null, label: "Add to milestone" },
                  ...milestones
                    .map((one, index) => ({
                      value: index as number | null,
                      label: one.title,
                      held: one.holds.includes(topic.id),
                    }))
                    .filter((one) => !one.held)
                    .map(({ value, label: name }) => ({ value, label: name })),
                ]}
                onChange={(index) => index != null && onAddTo(index)}
              />
            ) : null}
          </div>
        </>
      ) : null}
      <h3>Note</h3>
      <textarea
        className="note"
        placeholder="Your own words on this topic"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        onBlur={() => note !== choice.note && onNote(note)}
      />
    </aside>
  );
}

const STATE: Record<TopicCard["status"], string> = {
  locked: "Locked",
  new: "Ready",
  learning: "Learning",
  due: "Due",
  retained: "Learned",
};

function CourseMenu({
  onSettings,
  onLoad,
  onReveal,
  onRemove,
}: {
  onSettings: () => void;
  onLoad: () => void;
  onReveal: () => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  const pick = (run: () => void) => () => {
    setOpen(false);
    run();
  };
  return (
    <div className="menu" ref={box}>
      <button
        type="button"
        className="btn icon"
        aria-label="Course"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        ⋯
      </button>
      {open ? (
        <div className="popover right" role="menu">
          <button type="button" role="menuitem" onClick={pick(onSettings)}>
            Course settings…
          </button>
          <button type="button" role="menuitem" onClick={pick(onLoad)}>
            Load a milestone…
          </button>
          <button type="button" role="menuitem" onClick={pick(onReveal)}>
            Show in folder
          </button>
          <button type="button" role="menuitem" className="danger" onClick={pick(onRemove)}>
            Remove from library
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** A course's own settings, on a page of their own, as the app's are: how it is studied, its
 *  milestones, where it is, and taking it out of the library. A change is kept as it is made. */
function CourseSettingsPage({
  entry,
  study,
  onBack,
  onSave,
  onLoad,
  onReveal,
  onRemove,
}: {
  entry: CourseEntry;
  study: CourseStudyView;
  onBack: () => void;
  onSave: (settings: CourseSettings) => void;
  onLoad: () => void;
  onReveal: () => void;
  onRemove: () => void;
}) {
  const now: CourseSettings = {
    priority: study.priority ?? 4,
    newPerDay: study.newPerDay,
    minutesPerDay: study.minutesPerDay,
    retention: study.retention,
  };
  const save = (change: Partial<CourseSettings>) => onSave({ ...now, ...change });
  const [newPerDay, setNewPerDay] = useState(study.newPerDay == null ? "" : String(study.newPerDay));
  const [minutes, setMinutes] = useState(study.minutesPerDay == null ? "" : String(study.minutesPerDay));
  const [sure, setSure] = useState(false);
  const count = (text: string) => (text.trim() === "" ? null : Math.max(0, Math.round(Number(text))));
  const number = (text: string, set: (text: string) => void, key: "newPerDay" | "minutesPerDay") => (
    <input
      aria-label={key === "newPerDay" ? "New topics a day" : "Minutes a day"}
      className="number"
      inputMode="numeric"
      placeholder="Any"
      value={text}
      onChange={(event) => set(event.target.value.replace(/[^0-9]/g, ""))}
      onBlur={() => count(text) !== now[key] && save({ [key]: count(text) })}
      onKeyDown={(event) => {
        if (event.key === "Enter") (event.target as HTMLInputElement).blur();
      }}
    />
  );
  return (
    <div className="course-settings-page">
      <nav className="crumbs page-crumbs">
        <button type="button" className="crumb" onClick={onBack}>
          {entry.title}
        </button>
        <span>Settings</span>
      </nav>
      <h1 className="pane-title">Settings</h1>

      <section className="setting-group">
        <h2>Studying</h2>
        <div className="setting-row">
          <span className="setting-name">
            Priority
            <span className="setting-hint">Higher comes up more often when several courses are studied</span>
          </span>
          <Select<number>
            label="Course priority"
            value={now.priority ?? 4}
            options={PRIORITIES}
            onChange={(priority) => save({ priority })}
          />
        </div>
        <div className="setting-row">
          <span className="setting-name">
            New topics a day
            <span className="setting-hint">Empty for no limit</span>
          </span>
          {number(newPerDay, setNewPerDay, "newPerDay")}
        </div>
        <div className="setting-row">
          <span className="setting-name">
            Minutes a day
            <span className="setting-hint">After these, only reviews</span>
          </span>
          {number(minutes, setMinutes, "minutesPerDay")}
        </div>
        <div className="setting-row">
          <span className="setting-name">
            Retention
            <span className="setting-hint">How likely you are to recall a topic when it comes back</span>
          </span>
          <Select<number | null>
            label="Retention"
            value={now.retention}
            options={[
              { value: null, label: `Yours, ${Math.round(study.learnerRetention * 100)}%` },
              ...[0.8, 0.85, 0.9, 0.93, 0.95, 0.97].map((one) => ({ value: one, label: `${Math.round(one * 100)}%` })),
            ]}
            onChange={(retention) => save({ retention })}
          />
        </div>
      </section>

      <section className="setting-group">
        <h2>Milestones</h2>
        <div className="setting-row">
          <span className="setting-name">
            Load a milestone
            <span className="setting-hint">From a file, such as one a teacher shares</span>
          </span>
          <button type="button" className="btn" onClick={onLoad}>
            Choose…
          </button>
        </div>
      </section>

      <section className="setting-group">
        <h2>Course</h2>
        <div className="setting-row">
          <span className="setting-name">
            Folder
            <span className="setting-hint mono">{entry.root}</span>
          </span>
          <button type="button" className="btn" onClick={onReveal}>
            Show
          </button>
        </div>
        <div className="setting-row">
          <span className="setting-name">
            Remove from library
            <span className="setting-hint">Your answers stay in your log, and come back if you add it again</span>
          </span>
          {sure ? (
            <span className="confirm">
              <button type="button" className="btn" onClick={() => setSure(false)}>
                Keep
              </button>
              <button type="button" className="btn destructive" onClick={onRemove}>
                Remove
              </button>
            </span>
          ) : (
            <button type="button" className="btn" onClick={() => setSure(true)}>
              Remove…
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

/** What can be done to the topics picked, after Linear's bar: add them to a milestone, or a new
 *  one, give them a priority, set them aside, or take them out of the milestone in view. */
function PickedBar({
  count,
  milestones,
  inMilestone,
  onAddTo,
  onNewMilestone,
  onRemoveFrom,
  onPriority,
  onLater,
  onKnown,
  onClear,
}: {
  count: number;
  onKnown: () => void;
  milestones: MilestoneView[];
  inMilestone: number | null;
  onAddTo: (index: number) => void;
  onNewMilestone: () => void;
  onRemoveFrom: (index: number) => void;
  onPriority: (priority: number) => void;
  onLater: () => void;
  onClear: () => void;
}) {
  return (
    <div className="picked-bar" role="toolbar" aria-label="Picked topics">
      <span className="picked-count">{count} picked</span>
      <Select<number>
        label="Add to milestone"
        value={-1}
        options={[
          { value: -1, label: "Add to milestone" },
          ...milestones.map((one, index) => ({
            value: index,
            label: one.title,
            icon: <span className="diamond small" aria-hidden="true" />,
          })),
          { value: -2, label: "New milestone…" },
        ]}
        onChange={(index) => (index === -2 ? onNewMilestone() : index >= 0 ? onAddTo(index) : undefined)}
      />
      {inMilestone != null ? (
        <button type="button" className="btn" onClick={() => onRemoveFrom(inMilestone)}>
          Remove from milestone
        </button>
      ) : null}
      <Select<number>
        label="Priority"
        value={0}
        options={[{ value: 0, label: "Priority" }, ...PRIORITIES]}
        onChange={(priority) => priority && onPriority(priority)}
      />
      <MoreMenu
        label="More"
        up
        items={[
          { label: "Set aside for later", run: onLater },
          { label: "I already know these", run: onKnown },
        ]}
      />
      <button type="button" className="btn icon" aria-label="Clear" title="Clear (Esc)" onClick={onClear}>
        ×
      </button>
    </div>
  );
}

/** A quiet ⋯ menu, for what is done now and then. */
function MoreMenu({
  label,
  items,
  up = false,
}: {
  label: string;
  items: { label: string; keys?: string; run: () => void }[];
  /** Opens upward, from a bar at the foot of the window. */
  up?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div className="menu" ref={box}>
      <button type="button" className="btn icon" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        ⋯
      </button>
      {open ? (
        <div className={up ? "popover right up" : "popover right"} role="menu">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.run();
              }}
            >
              <span className="popover-label">{item.label}</span>
              {item.keys ? <kbd>{item.keys}</kbd> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
