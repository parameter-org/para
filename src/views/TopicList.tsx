// A course's topics as one list, after Linear: grouped by status, priority, section, or
// milestone, each group under a header with its count. A row has where the topic stands,
// its priority, its title, and its recall. Rows drag with the pointer: within Up next to
// set the order, and between priorities to set the priority. By section, the list is the
// course's own tree, as Obsidian shows a vault.

import { useEffect, useMemo, useRef, useState } from "react";
import type { MilestoneView, TopicCard } from "../types";
import { Sparkline } from "./charts";
import { until } from "./shared";

export type GroupBy = "status" | "priority" | "section" | "milestone";
export const GROUP_BY: { value: GroupBy; label: string }[] = [
  { value: "status", label: "Status" },
  { value: "priority", label: "Priority" },
  { value: "section", label: "Section" },
  { value: "milestone", label: "Milestone" },
];

export const PRIORITY_NAME: Record<number, string> = { 1: "Urgent", 2: "High", 3: "Medium", 4: "No priority" };

/** Where a row was dropped: its group, and the topic it now comes before, or null for the end. */
export interface Drop {
  group: string;
  before: string | null;
}

interface Group {
  key: string;
  name: string;
  icon: React.ReactNode;
  topics: TopicCard[];
  /** Rows may be dragged within it, and into it. */
  sortable: boolean;
}

export function TopicList({
  course,
  topics,
  groupBy,
  upNext,
  selected,
  priorityOf,
  targetOf,
  isLater,
  isKnown,
  milestones,
  onSelect,
  onMove,
  picked,
  onPick,
}: {
  /** The topics picked for something done to several at once. */
  picked: Set<string>;
  /** Pick or unpick topics: one toggled, a range to it, or several at once. */
  onPick: (topics: string[], how: "toggle" | "range" | "add") => void;
  course: string;
  topics: TopicCard[];
  groupBy: GroupBy;
  /** Up next, in the learner's order. */
  upNext: TopicCard[];
  selected: string | null;
  priorityOf: (topic: string) => number;
  targetOf: (topic: string) => number;
  isLater: (topic: string) => boolean;
  isKnown: (topic: string) => boolean;
  milestones: MilestoneView[];
  onSelect: (topic: string) => void;
  onMove: (topic: string, drop: Drop) => void;
}) {
  const order = useMemo(() => new Map(upNext.map((topic, index) => [topic.id, index])), [upNext]);
  const groups = useMemo<Group[]>(() => {
    const byOrder = (list: TopicCard[]) =>
      [...list].sort((left, right) => (order.get(left.id) ?? 1e9) - (order.get(right.id) ?? 1e9));
    if (groupBy === "status") {
      const learning = topics.filter((topic) => !isLater(topic.id) && topic.status === "learning");
      const learned = topics.filter(
        (topic) => !isLater(topic.id) && (topic.status === "retained" || topic.status === "due"),
      );
      const later = topics.filter((topic) => isLater(topic.id));
      return [
        { key: "learning", name: "Learning", icon: <StateIcon state="learning" />, topics: learning, sortable: false },
        { key: "next", name: "Up next", icon: <StateIcon state="new" />, topics: upNext, sortable: true },
        { key: "learned", name: "Learned", icon: <StateIcon state="retained" />, topics: learned, sortable: false },
        { key: "later", name: "Later", icon: <StateIcon state="later" />, topics: later, sortable: false },
      ].filter((group) => group.topics.length || group.key === "next");
    }
    if (groupBy === "priority") {
      return [1, 2, 3, 4].map((priority) => ({
        key: String(priority),
        name: PRIORITY_NAME[priority],
        icon: <PriorityIcon priority={priority} />,
        topics: byOrder(topics.filter((topic) => priorityOf(topic.id) === priority)),
        sortable: true,
      }));
    }
    if (groupBy === "milestone") {
      const inOne = new Set(milestones.flatMap((milestone) => milestone.holds));
      return [
        ...milestones.map((milestone) => ({
          key: `m ${milestone.title}`,
          name: milestone.title,
          icon: <span className="diamond" aria-hidden="true" />,
          topics: byOrder(topics.filter((topic) => milestone.holds.includes(topic.id))),
          sortable: false,
        })),
        {
          key: "none",
          name: "No milestone",
          icon: <span className="diamond empty" aria-hidden="true" />,
          topics: byOrder(topics.filter((topic) => !inOne.has(topic.id))),
          sortable: false,
        },
      ].filter((group) => group.topics.length);
    }
    return [];
  }, [groupBy, isLater, milestones, order, priorityOf, topics, upNext]);

  // Dragging, with the pointer: a row moves once the pointer has gone a few pixels.
  const [drag, setDrag] = useState<{ topic: string; y: number } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const press = useRef<{ topic: string; group: string; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const list = useRef<HTMLDivElement>(null);

  const dropAt = (y: number): Drop | null => {
    const root = list.current;
    if (!root) return null;
    for (const group of root.querySelectorAll<HTMLElement>("[data-sortable]")) {
      const box = group.getBoundingClientRect();
      if (y < box.top - 6 || y > box.bottom + 6) continue;
      const rows = [...group.querySelectorAll<HTMLElement>("[data-row]")];
      const before = rows.find((row) => {
        const rect = row.getBoundingClientRect();
        return y < rect.top + rect.height / 2;
      });
      return { group: group.dataset.sortable ?? "", before: before?.dataset.row ?? null };
    }
    return null;
  };

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const start = press.current;
      if (!start) return;
      if (!dragged.current && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return;
      dragged.current = true;
      setDrag({ topic: start.topic, y: event.clientY });
      setDrop(dropAt(event.clientY));
    };
    const up = (event: PointerEvent) => {
      const start = press.current;
      press.current = null;
      if (start && dragged.current) {
        const target = dropAt(event.clientY);
        if (target && target.before !== start.topic) onMove(start.topic, target);
      }
      setDrag(null);
      setDrop(null);
      // The click that ends a drag is not a selection.
      setTimeout(() => {
        dragged.current = false;
      }, 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  });

  const row = (topic: TopicCard, group: Group, depth = 0) => {
    const priority = priorityOf(topic.id);
    const later = isLater(topic.id);
    const state = later ? "later" : topic.status;
    const mine = milestones.filter((milestone) => milestone.holds.includes(topic.id));
    const lifting = drag?.topic === topic.id;
    return (
      <div
        key={topic.id}
        data-topic={topic.id}
        data-row={group.sortable ? topic.id : undefined}
        className={`topic-row${selected === topic.id ? " on" : ""}${picked.has(topic.id) ? " picked" : ""}${lifting ? " lifting" : ""}${
          drop && drop.group === group.key && drop.before === topic.id && drag?.topic !== topic.id ? " drop-before" : ""
        }${topic.status === "locked" || later ? " faint" : ""}`}
        style={depth ? ({ "--depth": depth } as React.CSSProperties) : undefined}
      >
        <button
          type="button"
          className="topic-main"
          onPointerDown={(event) => {
            if (!group.sortable || event.button !== 0) return;
            press.current = { topic: topic.id, group: group.key, x: event.clientX, y: event.clientY };
          }}
          onClick={(event) => {
            if (dragged.current) return;
            // As Linear does: Cmd or Ctrl picks one more, Shift picks up to it, a plain click opens it.
            if (event.metaKey || event.ctrlKey) onPick([topic.id], "toggle");
            else if (event.shiftKey) onPick([topic.id], "range");
            else onSelect(topic.id);
          }}
        >
          <span
            className={picked.has(topic.id) ? "pick-box on" : "pick-box"}
            role="checkbox"
            aria-checked={picked.has(topic.id)}
            aria-label={`Pick ${topic.title}`}
            tabIndex={-1}
            onClick={(event) => {
              event.stopPropagation();
              onPick([topic.id], event.shiftKey ? "range" : "toggle");
            }}
            onKeyDown={() => {}}
          />
          <PriorityIcon priority={priority} />
          <StateIcon state={state} />
          <span className="topic-title">{topic.title}</span>
          {isKnown(topic.id) && topic.learnedAt == null ? <span className="chip known">Checking</span> : null}
          {groupBy !== "milestone"
            ? mine.map((milestone) => (
                <span key={milestone.title} className="chip">
                  <span className="diamond small" aria-hidden="true" />
                  {milestone.title}
                </span>
              ))
            : null}
          <span className="topic-data">
            {topic.answers || topic.learnedAt ? <Sparkline values={topic.recent} target={targetOf(topic.id)} /> : null}
            <span className="topic-value">
              {topic.recall != null && topic.learnedAt != null ? `${Math.round(topic.recall * 100)}%` : ""}
            </span>
            <span className="topic-when">{when(topic)}</span>
          </span>
        </button>
      </div>
    );
  };

  if (groupBy === "section") {
    return (
      <div className="topic-list" ref={list}>
        <SectionTree
          course={course}
          topics={topics}
          isLater={isLater}
          row={(topic, depth) => row(topic, SECTION, depth)}
          onPickAll={(ids) => onPick(ids, "add")}
        />
      </div>
    );
  }

  return (
    <div className={`topic-list${drag ? " dragging" : ""}${picked.size ? " picking" : ""}`} ref={list}>
      {groups.map((group) => (
        <GroupBlock
          key={group.key}
          group={group}
          dropAtEnd={drop?.group === group.key && drop.before == null && !!drag}
        >
          {group.topics.map((topic) => row(topic, group))}
        </GroupBlock>
      ))}
    </div>
  );
}

const SECTION: Group = { key: "section", name: "", icon: null, topics: [], sortable: false };

function GroupBlock({ group, dropAtEnd, children }: { group: Group; dropAtEnd: boolean; children: React.ReactNode }) {
  const [closed, setClosed] = useState(group.key === "learned" && group.topics.length > 10);
  return (
    <section className="topic-group" data-sortable={group.sortable ? group.key : undefined}>
      <h2 className="group-head">
        <button type="button" onClick={() => setClosed(!closed)} aria-expanded={!closed}>
          <span className={closed ? "caret" : "caret open"} aria-hidden="true" />
          {group.icon}
          <span className="group-name">{group.name}</span>
          <span className="group-count">{group.topics.length}</span>
        </button>
      </h2>
      {closed ? null : (
        <div className="group-rows">
          {children}
          {!group.topics.length ? <p className="group-empty">Nothing here</p> : null}
          <div className={dropAtEnd ? "drop-end on" : "drop-end"} />
        </div>
      )}
    </section>
  );
}

/** Where a topic stands, as Linear draws a status: empty when ready, half when learning,
 *  full when learned, an amber ring when due, dashed when locked or later. */
export function StateIcon({ state }: { state: string }) {
  return (
    <svg className={`state state-${state}`} width="14" height="14" viewBox="0 0 14 14" aria-label={STATE_NAME[state]}>
      <title>{STATE_NAME[state]}</title>
      <circle cx="7" cy="7" r="5.5" className="state-ring" />
      {state === "learning" ? <path d="M7 3.5a3.5 3.5 0 0 1 0 7Z" className="state-fill" /> : null}
      {state === "retained" ? <path d="M4.4 7.2l1.8 1.8 3.4-3.6" className="state-check" /> : null}
      {state === "due" ? <circle cx="7" cy="7" r="2" className="state-fill" /> : null}
    </svg>
  );
}

const STATE_NAME: Record<string, string> = {
  new: "Ready",
  locked: "Locked",
  learning: "Learning",
  retained: "Learned",
  due: "Due for review",
  later: "Later",
};

/** Priority, as Linear draws it: bars for 2 and 3, an alert for 1, dots for none. */
export function PriorityIcon({ priority }: { priority: number }) {
  return (
    <svg
      className={`prio prio-${priority}`}
      width="14"
      height="14"
      viewBox="0 0 14 14"
      aria-label={PRIORITY_NAME[priority]}
    >
      <title>{PRIORITY_NAME[priority]}</title>
      {priority === 1 ? (
        <>
          <rect x="1" y="1" width="12" height="12" rx="3" className="prio-box" />
          <path d="M7 4v3.6" className="prio-mark" />
          <circle cx="7" cy="9.8" r="0.9" className="prio-dot" />
        </>
      ) : priority === 4 ? (
        <>
          <circle cx="3.5" cy="7" r="0.9" className="prio-none" />
          <circle cx="7" cy="7" r="0.9" className="prio-none" />
          <circle cx="10.5" cy="7" r="0.9" className="prio-none" />
        </>
      ) : (
        [0, 1, 2].map((bar) => (
          <rect
            key={bar}
            x={2 + bar * 3.6}
            y={10 - bar * 3}
            width="2.4"
            height={2 + bar * 3}
            rx="0.8"
            className={bar < (priority === 2 ? 3 : 2) ? "prio-bar on" : "prio-bar"}
          />
        ))
      )}
    </svg>
  );
}

/** A section's folder name as a heading: `given` is Given, `expected-value` is Expected value. */
export function label(part: string): string {
  const words = part.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

interface Folder {
  path: string;
  name: string;
  folders: Folder[];
  topics: TopicCard[];
}

/** The course's sections as a tree, in the author's order: each topic in the folder its name says. */
export function tree(topics: TopicCard[]): Folder {
  const root: Folder = { path: "", name: "", folders: [], topics: [] };
  for (const topic of topics) {
    let at = root;
    const parts = topic.group ? topic.group.split("/") : [];
    parts.forEach((part, index) => {
      const path = parts.slice(0, index + 1).join("/");
      let next = at.folders.find((folder) => folder.path === path);
      if (!next) {
        next = { path, name: part, folders: [], topics: [] };
        at.folders.push(next);
      }
      at = next;
    });
    at.topics.push(topic);
  }
  return root;
}

function everyTopic(folder: Folder): TopicCard[] {
  return [...folder.topics, ...folder.folders.flatMap(everyTopic)];
}

/** The course's sections, after Obsidian's file tree: folders open and close, with guides
 *  down each level and how much of each is learned. */
function SectionTree({
  course,
  topics,
  isLater,
  row,
  onPickAll,
}: {
  course: string;
  topics: TopicCard[];
  isLater: (topic: string) => boolean;
  row: (topic: TopicCard, depth: number) => React.ReactNode;
  /** Pick every topic of a section. */
  onPickAll: (topics: string[]) => void;
}) {
  const key = `para.outline.${course}`;
  const [closed, setClosed] = useState<Set<string>>(() => new Set(JSON.parse(localStorage.getItem(key) ?? "[]")));
  const toggle = (path: string) => {
    const next = new Set(closed);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setClosed(next);
    localStorage.setItem(key, JSON.stringify([...next]));
  };
  const root = useMemo(() => tree(topics), [topics]);
  const level = (folder: Folder, depth: number): React.ReactNode => (
    <div className={depth ? "tree nested" : "tree"}>
      {folder.folders.map((child) => {
        const all = everyTopic(child).filter((topic) => !isLater(topic.id));
        const learned = all.filter((topic) => topic.learnedAt != null).length;
        const open = !closed.has(child.path);
        return (
          <div key={child.path} className="tree-folder">
            <button
              type="button"
              className="tree-head"
              aria-expanded={open}
              title="⌘-click to pick the whole section"
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey)
                  onPickAll(everyTopic(child).map((topic) => topic.id));
                else toggle(child.path);
              }}
            >
              <span className={open ? "caret open" : "caret"} aria-hidden="true" />
              <FolderIcon open={open} />
              <span className="tree-name">{label(child.name)}</span>
              <span className="tree-bar" aria-hidden="true">
                <span style={{ width: `${all.length ? (learned / all.length) * 100 : 0}%` }} />
              </span>
              <span className="tree-count">
                {learned}/{all.length}
              </span>
              <span
                className="tree-pick"
                role="button"
                tabIndex={-1}
                onClick={(event) => {
                  event.stopPropagation();
                  onPickAll(everyTopic(child).map((topic) => topic.id));
                }}
                onKeyDown={() => {}}
              >
                Pick all
              </span>
            </button>
            {open ? level(child, depth + 1) : null}
          </div>
        );
      })}
      {folder.topics.map((topic) => row(topic, depth))}
    </div>
  );
  return level(root, 0);
}

function FolderIcon({ open }: { open: boolean }) {
  return (
    <svg className="folder" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      {open ? (
        <path d="M1.5 4.5V3a1 1 0 0 1 1-1h2.8l1.2 1.3h5a1 1 0 0 1 1 1V5M1.5 4.5h11l-1.2 6.5a1 1 0 0 1-1 .8H2.6a1 1 0 0 1-1-.8Z" />
      ) : (
        <path d="M1.5 3a1 1 0 0 1 1-1h2.8l1.2 1.3h5a1 1 0 0 1 1 1V11a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1Z" />
      )}
    </svg>
  );
}

function when(topic: TopicCard): string {
  if (topic.status === "locked") return "";
  if (topic.status === "learning") return `${topic.successes} of 3`;
  if (topic.dueInDays != null) return topic.dueInDays <= 0 ? "due" : until(topic.dueInDays);
  return "";
}
