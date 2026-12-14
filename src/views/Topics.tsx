// Topics: every topic of the course, grouped as its folders group them, with where each
// stands, and a way to practise it, ask it next, prefer it, or set it aside.

import { useMemo, useState } from "react";
import { studyBy } from "../api";
import type { CourseSnapshot, QueueView, Status, TopicCard } from "../types";
import { Meter, recallText, TopicActions, until } from "./shared";

type Filter = "all" | Status | "aside";

const FILTERS: [Filter, string][] = [
  ["all", "All"],
  ["due", "Due"],
  ["learning", "Learning"],
  ["new", "New"],
  ["retained", "Learned"],
  ["locked", "Locked"],
  ["aside", "Set aside"],
];

const STATUS: Record<Status, string> = {
  locked: "Locked",
  new: "New",
  learning: "Learning",
  due: "Due",
  retained: "Learned",
};

export function Topics({
  course,
  queue,
  onChanged,
  onPractise,
}: {
  course: CourseSnapshot;
  queue: QueueView | null;
  onChanged: () => void;
  onPractise: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const preferred = new Set(queue?.prefer ?? []);
  const aside = new Map((queue?.setAside ?? []).map((item) => [item.topic, item.why]));

  const shown = course.topics.filter((topic) => {
    if (filter === "aside" ? !aside.has(topic.id) : filter !== "all" && topic.status !== filter) return false;
    const words = search.trim().toLowerCase();
    return !words || topic.title.toLowerCase().includes(words) || topic.id.includes(words);
  });
  const groups = useMemo(() => {
    const byGroup = new Map<string, TopicCard[]>();
    for (const topic of shown) byGroup.set(topic.group, [...(byGroup.get(topic.group) ?? []), topic]);
    return [...byGroup].sort(([left], [right]) => left.localeCompare(right));
  }, [shown]);
  const count = (status: Filter) =>
    status === "all"
      ? course.topics.length
      : status === "aside"
        ? aside.size
        : course.topics.filter((topic) => topic.status === status).length;

  return (
    <div className="view">
      <div className="work wide">
        <h1 className="prompt">Topics</h1>
        <div className="toolbar">
          <div className="segmented" role="tablist" aria-label="Show">
            {FILTERS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={filter === value}
                className={filter === value ? "on" : ""}
                onClick={() => setFilter(value)}
              >
                {label} <span className="count">{count(value)}</span>
              </button>
            ))}
          </div>
          <input
            className="search"
            type="search"
            placeholder="Find a topic"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        {groups.map(([group, topics]) => (
          <section key={group} className="panel">
            <header className="panel-head">
              <h2>{group ? group.split("/").map(words).join(" › ") : "Topics"}</h2>
              <span className="label">{topics.length}</span>
            </header>
            <ul className="rows">
              {topics.map((topic) => (
                <li key={topic.id} className="row topic-row">
                  <span className={`badge status-${topic.status}`}>{STATUS[topic.status]}</span>
                  <span className="row-title">
                    {preferred.has(topic.id) ? <span title="Priority">★ </span> : null}
                    {topic.title}
                  </span>
                  <span className="row-meta wide">
                    <Meter value={topic.recall} label={`recall ${recallText(topic.recall)}`} />
                    {topic.recall != null ? recallText(topic.recall) : "–"}
                    {topic.dueInDays != null ? ` · due ${until(topic.dueInDays)}` : ""}
                    {` · ${topic.answers} answered`}
                  </span>
                  <span className="row-actions">
                    {topic.status !== "locked" && !aside.has(topic.id) ? (
                      <button
                        type="button"
                        className="chip"
                        title="Practise only this topic"
                        onClick={() => studyBy(`topic/${topic.id}`).then(onPractise, onChanged)}
                      >
                        Practise
                      </button>
                    ) : null}
                  </span>
                  {topic.status !== "locked" ? (
                    <TopicActions
                      topic={topic.id}
                      preferred={preferred.has(topic.id)}
                      pinned={queue?.pinned === topic.id}
                      aside={aside.get(topic.id) ?? null}
                      onDone={onChanged}
                    />
                  ) : (
                    <span className="row-actions quiet-note">Needs what it requires first</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!groups.length ? <p className="quiet">No topic matches.</p> : null}
      </div>
    </div>
  );
}

/** A folder name as words: `01-the-basics` is "The basics". */
function words(part: string): string {
  const text = part.replace(/^\d+[-_]/, "").replace(/[-_]/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
