// A course as the learner's plan for it: one line of where it stands, its milestones, and
// its topics as a list, a timeline, or a prerequisite map. The list is grouped by where
// each topic stands; Up next is in the learner's order, set by priority and by dragging.
// A selected topic opens its detail beside the list. Every action is a command with a key,
// listed in the command palette.

import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  courseStudy,
  explain,
  libraryRemove,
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
import { Problems } from "./Sidebar";
import { until } from "./shared";
import { type Drop, GROUP_BY, type GroupBy, label, TopicList } from "./TopicList";

type View = "list" | "progress" | "map";
const VIEWS: View[] = ["list", "progress", "map"];
const VIEW_NAME: Record<View, string> = { list: "List", progress: "Progress", map: "Map" };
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
  onPalette,
}: {
  entry: CourseEntry;
  course: CourseView | null;
  onChanged: () => void;
  /** Start a session, after the plan changed. */
  onStudy: () => void;
  onLibraryChanged: () => void;
  /** How the palette gets this page's commands. */
  onCommands: (get: () => Command[]) => void;
  onPalette: () => void;
}) {
  const [study, setStudy] = useState<CourseStudyView | null>(null);
  const [view, setView] = useState<View>("list");
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState(false);
  const [goal, setGoal] = useState<{ index: number | null } | null>(null);
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [now] = useState(() => Date.now() / 1000);

  const id = entry.id;
  useEffect(() => {
    courseStudy(id).then(setStudy, (reason) => setFailed(explain(reason)));
  }, [id]);

  const topics = course?.topics ?? [];
  const byId = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics]);
  const choice = useCallback(
    (topic: string): TopicChoice => study?.topics[topic] ?? { state: null, priority: null, note: "" },
    [study],
  );
  const isLater = useCallback((topic: string) => choice(topic).state === "later", [choice]);
  const priorityOf = useCallback((topic: string) => choice(topic).priority ?? 4, [choice]);

  // Up next: what is still to be taught, locked or not, in the learner's order. What you know
  // comes first, as it is checked before anything new is taught, and what a topic needs always
  // comes before it.
  const upNext = useMemo(() => {
    const ranked = study?.ranked ?? topics.map((topic) => topic.id);
    const order = new Map(ranked.map((topic, index) => [topic, index]));
    const known = (topic: TopicCard) => (study?.topics[topic.id]?.state === "known" ? 0 : 1);
    const next = topics
      .filter((topic) => !isLater(topic.id) && (topic.status === "new" || topic.status === "locked"))
      .sort((left, right) => known(left) - known(right) || (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0));
    return withNeeds(
      next.map((topic) => topic.id),
      byId,
    ).map((topicId) => byId.get(topicId) as TopicCard);
  }, [byId, isLater, study, topics]);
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
      // What it needs comes with it, so the order can always be followed.
      changed(await setTopicOrder(id, withNeeds(ranked, byId)));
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
      { id: "goal", label: "New milestone", hint: "goal", keys: "G", run: () => setGoal({ index: null }) },
      { id: "course settings", label: `${entry.title} settings`, hint: "course", run: () => setEditing(true) },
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
    return list;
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
    const target = event.target as HTMLElement | null;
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
        <button type="button" className="btn kbd-button" onClick={onPalette} title="Commands (⌘K)">
          <kbd>⌘K</kbd>
        </button>
        <CourseMenu
          onSettings={() => setEditing(true)}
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
        <div className="pane-body">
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
              {finish.done
                ? " · done"
                : finish.at
                  ? ` · ~ ${shortDate(finish.at)} at your pace`
                  : learned.length
                    ? ""
                    : " · learn a few to see when you'll finish"}
            </p>
          ) : (
            <Problems title="Problems" items={entry.diagnostics} />
          )}
          {failed ? (
            <p className="error" role="alert">
              {failed}
            </p>
          ) : null}
          {study?.problem ? <p className="error">{study.problem}</p> : null}

          {editing && study ? (
            <CourseSettingsForm
              study={study}
              onCancel={() => setEditing(false)}
              onSave={(settings) =>
                setCourseSettings(id, settings).then((next) => {
                  changed(next);
                  setEditing(false);
                }, fail)
              }
            />
          ) : null}
          <section className="milestones" aria-label="Milestones">
            {milestones.map((milestone, index) => (
              <MilestoneCard
                key={`${milestone.title} ${milestone.by}`}
                milestone={milestone}
                topics={topics}
                now={now}
                fallback={study?.newPerDay ?? null}
                onEdit={() => setGoal({ index })}
              />
            ))}
            {goal ? (
              <MilestoneForm
                topics={topics}
                initial={goal.index == null ? null : milestones[goal.index]}
                now={now}
                fallback={study?.newPerDay ?? null}
                onCancel={() => setGoal(null)}
                onDelete={
                  goal.index == null
                    ? undefined
                    : () => {
                        void saveMilestones(milestones.filter((_, index) => index !== goal.index).map(plain));
                        setGoal(null);
                      }
                }
                onSave={(milestone) => {
                  const list = milestones.map(plain);
                  if (goal.index == null) list.push(milestone);
                  else list[goal.index] = milestone;
                  list.sort((left, right) => left.by.localeCompare(right.by));
                  void saveMilestones(list);
                  setGoal(null);
                }}
              />
            ) : entry.open ? (
              <button type="button" className="add-goal" onClick={() => setGoal({ index: null })}>
                + Milestone <kbd>G</kbd>
              </button>
            ) : null}
          </section>

          <div className="tabs" role="tablist">
            {VIEWS.map((one) => (
              <button
                key={one}
                type="button"
                role="tab"
                aria-selected={view === one}
                className={view === one ? "on" : ""}
                onClick={() => setView(one)}
              >
                {VIEW_NAME[one]}
              </button>
            ))}
            <span className="tabs-key">
              <kbd>V</kbd>
            </span>
            {view === "list" ? (
              <label className="group-by">
                <span>Group by</span>
                <select value={groupBy} onChange={(event) => chooseGroup(event.target.value as GroupBy)}>
                  {GROUP_BY.map((one) => (
                    <option key={one.value} value={one.value}>
                      {one.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          {view === "list" ? (
            <TopicList
              course={id}
              topics={topics}
              groupBy={groupBy}
              upNext={upNext}
              selected={selected}
              priorityOf={priorityOf}
              targetOf={targetOf}
              isLater={isLater}
              isKnown={isKnown}
              milestones={milestones}
              onSelect={(topic) => {
                setSelected(topic);
                setDetail(true);
              }}
              onMove={moved}
            />
          ) : null}
          {view === "progress" ? (
            <ProgressView
              topics={inScope}
              targetOf={targetOf}
              now={now}
              finish={finish}
              milestones={milestones}
              fallback={study?.newPerDay ?? null}
              onMilestone={(index) => setGoal({ index })}
            />
          ) : null}
          {view === "map" ? (
            <PrereqMap
              topics={topics}
              later={new Set(topics.filter((topic) => isLater(topic.id)).map((topic) => topic.id))}
              selected={selected}
              onSelect={(topic) => {
                setSelected(topic);
                setDetail(true);
              }}
            />
          ) : null}
        </div>

        {detail && current ? (
          <TopicDetail
            course={id}
            topic={current}
            topics={topics}
            choice={choice(current.id)}
            milestones={milestones.filter((milestone) => milestone.holds.includes(current.id))}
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

/** `order` with each topic's prerequisites, of those in it, moved to just before it. */
export function withNeeds(order: string[], byId: Map<string, TopicCard>): string[] {
  const inList = new Set(order);
  const out: string[] = [];
  const placed = new Set<string>();
  const place = (topic: string, path: Set<string>) => {
    if (placed.has(topic) || path.has(topic)) return;
    path.add(topic);
    for (const need of byId.get(topic)?.requires ?? []) if (inList.has(need)) place(need, path);
    placed.add(topic);
    out.push(topic);
  };
  for (const topic of order) place(topic, new Set());
  return out;
}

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

function MilestoneCard({
  milestone,
  topics,
  now,
  fallback,
  onEdit,
}: {
  milestone: MilestoneView;
  topics: TopicCard[];
  now: number;
  fallback: number | null;
  onEdit: () => void;
}) {
  const progress = milestoneProgress(milestone, topics, now, fallback);
  const fraction = progress.total ? progress.learned / progress.total : 0;
  return (
    <button type="button" className={`milestone standing-${progress.standing}`} onClick={onEdit}>
      <span className="milestone-head">
        <span className="milestone-title">{milestone.title}</span>
        <span className="milestone-date">
          {shortDate(endOfDay(milestone.by))} ·{" "}
          {milestone.target === "ready"
            ? `ready at ${Math.round((milestone.recall ?? 0.95) * 100)}%`
            : milestone.target === "covered"
              ? "covered"
              : "learned"}
        </span>
        <span className="standing">{STANDING[progress.standing]}</span>
      </span>
      <span className="milestone-bar" aria-hidden="true">
        <span style={{ width: `${fraction * 100}%` }} />
      </span>
      <span className="milestone-foot">
        <span>
          {progress.learned} of {progress.total} learned
          {progress.ready != null ? ` · ${progress.ready} ready on the day` : ""}
        </span>
        <span>
          {progress.standing === "done"
            ? ""
            : `${progress.daysLeft} days left · needs ${perWeek(progress.needsPerWeek)} a week${
                progress.projection.at ? ` · at your pace ${shortDate(progress.projection.at)}` : ""
              }`}
        </span>
      </span>
    </button>
  );
}

function perWeek(value: number): string {
  return value >= 10 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, "");
}

/** Making or changing a milestone, with the pace it needs shown as it is filled in. */
function MilestoneForm({
  topics,
  initial,
  now,
  fallback,
  onSave,
  onCancel,
  onDelete,
}: {
  topics: TopicCard[];
  initial: MilestoneView | null;
  now: number;
  fallback: number | null;
  onSave: (milestone: Milestone) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const inWeeks = new Date((now + 28 * 86_400) * 1000);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [by, setBy] = useState(
    initial?.by ??
      `${inWeeks.getFullYear()}-${String(inWeeks.getMonth() + 1).padStart(2, "0")}-${String(inWeeks.getDate()).padStart(2, "0")}`,
  );
  const [target, setTarget] = useState<Target>(initial?.target ?? "learned");
  const [recall, setRecall] = useState(initial?.recall ?? 0.95);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(initial?.holds ?? topics.map((topic) => topic.id)));
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);

  const draft: MilestoneView = {
    title: title || "Milestone",
    topics: [...picked],
    holds: [...picked],
    by,
    target,
    recall,
    recallOnDate: initial?.recallOnDate ?? {},
  };
  const progress = by ? milestoneProgress(draft, topics, now, fallback) : null;
  const toggle = (topic: string) => {
    const next = new Set(picked);
    if (next.has(topic)) next.delete(topic);
    else {
      // A topic brings what it needs.
      const add = (id: string) => {
        next.add(id);
        for (const need of topics.find((one) => one.id === id)?.requires ?? []) if (!next.has(need)) add(need);
      };
      add(topic);
    }
    setPicked(next);
  };
  const everything = picked.size === topics.length;
  return (
    <form
      className="milestone-form"
      role="dialog"
      aria-label="Milestone"
      onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim() || !by || !picked.size) return;
        onSave({
          title: title.trim(),
          by,
          target,
          recall: target === "ready" ? recall : null,
          topics: everything ? ["*"] : topics.filter((one) => picked.has(one.id)).map((one) => one.id),
        });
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
        <label>
          Target
          <select value={target} onChange={(event) => setTarget(event.target.value as Target)}>
            <option value="learned">Learned</option>
            <option value="covered">Covered</option>
            <option value="ready">Ready</option>
          </select>
        </label>
        {target === "ready" ? (
          <label>
            at
            <select value={recall} onChange={(event) => setRecall(Number(event.target.value))}>
              {[0.9, 0.93, 0.95, 0.97, 0.99].map((value) => (
                <option key={value} value={value}>
                  {Math.round(value * 100)}%
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button
          type="button"
          className="btn"
          onClick={() => setPicked(everything ? new Set() : new Set(topics.map((topic) => topic.id)))}
        >
          {everything ? "Clear" : "Everything"}
        </button>
      </div>
      <ul className="form-topics">
        {topics.map((topic) => (
          <li key={topic.id}>
            <label>
              <input type="checkbox" checked={picked.has(topic.id)} onChange={() => toggle(topic.id)} />
              {topic.title}
            </label>
          </li>
        ))}
      </ul>
      {progress?.total ? (
        <p className={`form-pace standing-${progress.standing}`}>
          {progress.total - progress.learned} to go in {progress.daysLeft} days: about {perWeek(progress.needsPerWeek)}{" "}
          a week. {progress.projection.at ? `At your pace, ${shortDate(progress.projection.at)}. ` : ""}
          <strong>{STANDING[progress.standing]}</strong>
        </p>
      ) : null}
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
        <button type="submit" className="btn primary" disabled={!title.trim() || !by || !picked.size}>
          Save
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
        <button type="button" className="btn" onClick={onLater}>
          {choice.state === "later" ? "Bring back" : "Later"} <kbd>L</kbd>
        </button>
        {topic.learnedAt == null ? (
          <button type="button" className="btn" onClick={onKnown}>
            {choice.state === "known" ? "Teach it" : "I know it"} <kbd>⇧K</kbd>
          </button>
        ) : null}
      </div>
      <div className="priority-pick" role="radiogroup" aria-label="Priority">
        {[1, 2, 3, 4].map((one) => (
          <button
            key={one}
            type="button"
            role="radio"
            aria-checked={priority === one}
            className={priority === one ? "on" : ""}
            onClick={() => onPriority(one)}
          >
            <span className={`flag p${one}`} /> {one}
          </button>
        ))}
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
          <p className="detail-sub">{milestones.map((one) => one.title).join(", ")}</p>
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
  onReveal,
  onRemove,
}: {
  onSettings: () => void;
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

/** A course's own settings: its priority among your courses, how much new a day, and how firmly it is kept. */
function CourseSettingsForm({
  study,
  onSave,
  onCancel,
}: {
  study: CourseStudyView;
  onSave: (settings: CourseSettings) => void;
  onCancel: () => void;
}) {
  const [priority, setPriority] = useState(study.priority ?? 4);
  const [newPerDay, setNewPerDay] = useState(study.newPerDay == null ? "" : String(study.newPerDay));
  const [minutes, setMinutes] = useState(study.minutesPerDay == null ? "" : String(study.minutesPerDay));
  const [retention, setRetention] = useState<number | null>(study.retention);
  const count = (text: string) => (text.trim() === "" ? null : Math.max(0, Math.round(Number(text))));
  return (
    <form
      className="milestone-form course-settings"
      role="dialog"
      aria-label="Course settings"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ priority, newPerDay: count(newPerDay), minutesPerDay: count(minutes), retention });
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="setting-row">
        <span className="setting-name">
          Priority
          <span className="setting-hint">Higher comes up more often in Play</span>
        </span>
        <div className="priority-pick" role="radiogroup" aria-label="Course priority">
          {[1, 2, 3, 4].map((one) => (
            <button
              key={one}
              type="button"
              role="radio"
              aria-checked={priority === one}
              className={priority === one ? "on" : ""}
              onClick={() => setPriority(one)}
            >
              <span className={`flag p${one}`} /> {one}
            </button>
          ))}
        </div>
      </div>
      <label className="setting-row">
        <span className="setting-name">New topics a day</span>
        <input
          className="number"
          inputMode="numeric"
          placeholder="Any"
          value={newPerDay}
          onChange={(event) => setNewPerDay(event.target.value.replace(/[^0-9]/g, ""))}
        />
      </label>
      <label className="setting-row">
        <span className="setting-name">
          Minutes a day
          <span className="setting-hint">After these, only reviews</span>
        </span>
        <input
          className="number"
          inputMode="numeric"
          placeholder="Any"
          value={minutes}
          onChange={(event) => setMinutes(event.target.value.replace(/[^0-9]/g, ""))}
        />
      </label>
      <label className="setting-row">
        <span className="setting-name">Retention</span>
        <select
          value={retention == null ? "" : String(retention)}
          onChange={(event) => setRetention(event.target.value === "" ? null : Number(event.target.value))}
        >
          <option value="">Yours, {Math.round(study.learnerRetention * 100)}%</option>
          {[0.8, 0.85, 0.9, 0.93, 0.95, 0.97].map((value) => (
            <option key={value} value={value}>
              {Math.round(value * 100)}%
            </option>
          ))}
        </select>
      </label>
      <div className="form-actions">
        <span className="spacer" />
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn primary">
          Save
        </button>
      </div>
    </form>
  );
}
