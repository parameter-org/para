// Topics: every topic of every course, grouped by course and then as its folders group
// them, with where each stands, and a way to practise it, ask it next, prefer it, or set
// it aside.

import { useState } from "react";
import { studyBy } from "../api";
import type { CourseView, QueueView, Status, TopicCard } from "../types";
import { CoursePicker, holds, Meter, recallText, TopicActions, until } from "./shared";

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
  courses,
  queue,
  onChanged,
  onPractise,
}: {
  courses: CourseView[];
  queue: QueueView | null;
  onChanged: () => void;
  onPractise: () => void;
}) {
  const [course, setCourse] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const asideOf = (id: string, topic: string) =>
    queue?.setAside.find((item) => item.course === id && item.topic === topic)?.why ?? null;
  const shownCourses = courses.filter((one) => course == null || one.id === course);
  const keep = (one: CourseView, topic: TopicCard) => {
    if (filter === "aside" ? !asideOf(one.id, topic.id) : filter !== "all" && topic.status !== filter) return false;
    const words = search.trim().toLowerCase();
    return !words || topic.title.toLowerCase().includes(words) || topic.id.includes(words);
  };
  const count = (status: Filter) =>
    shownCourses.reduce(
      (total, one) =>
        total +
        one.topics.filter((topic) =>
          status === "all" ? true : status === "aside" ? asideOf(one.id, topic.id) : topic.status === status,
        ).length,
      0,
    );
  let any = false;

  return (
    <div className="view">
      <div className="work wide">
        <h1 className="prompt">Topics</h1>
        <div className="toolbar">
          <CoursePicker courses={courses} value={course} onChange={setCourse} />
        </div>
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

        {shownCourses.map((one) => {
          const groups = new Map<string, TopicCard[]>();
          for (const topic of one.topics.filter((topic) => keep(one, topic))) {
            groups.set(topic.group, [...(groups.get(topic.group) ?? []), topic]);
          }
          if (!groups.size) return null;
          any = true;
          return (
            <div key={one.id} className="course-block">
              {courses.length > 1 ? <h2 className="course-heading">{one.title}</h2> : null}
              {[...groups]
                .sort(([left], [right]) => left.localeCompare(right))
                .map(([group, topics]) => (
                  <section key={group} className="panel">
                    <header className="panel-head">
                      <h2>{group ? group.split("/").map(words).join(" › ") : "Topics"}</h2>
                      <span className="label">{topics.length}</span>
                    </header>
                    <ul className="rows">
                      {topics.map((topic) => {
                        const aside = asideOf(one.id, topic.id);
                        const preferred = holds(queue?.prefer, one.id, topic.id);
                        return (
                          <li key={topic.id} className="row topic-row">
                            <span className={`badge status-${topic.status}`}>{STATUS[topic.status]}</span>
                            <span className="row-title">
                              {preferred ? <span title="Priority">★ </span> : null}
                              {topic.title}
                            </span>
                            <span className="row-meta wide">
                              <Meter value={topic.recall} label={`recall ${recallText(topic.recall)}`} />
                              {topic.recall != null ? recallText(topic.recall) : "–"}
                              {topic.dueInDays != null ? ` · due ${until(topic.dueInDays)}` : ""}
                              {` · ${topic.answers} answered`}
                            </span>
                            {topic.status !== "locked" ? (
                              <>
                                {!aside ? (
                                  <span className="row-actions">
                                    <button
                                      type="button"
                                      className="chip"
                                      title="Practise only this topic"
                                      onClick={() => studyBy(`topic/${one.id}/${topic.id}`).then(onPractise, onChanged)}
                                    >
                                      Practise
                                    </button>
                                  </span>
                                ) : null}
                                <TopicActions
                                  course={one.id}
                                  topic={topic.id}
                                  preferred={preferred}
                                  pinned={holds(queue?.pinned ? [queue.pinned] : [], one.id, topic.id)}
                                  aside={aside}
                                  onDone={onChanged}
                                />
                              </>
                            ) : (
                              <span className="row-actions quiet-note">Needs what it requires first</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
            </div>
          );
        })}
        {!any ? <p className="quiet">No topic matches.</p> : null}
      </div>
    </div>
  );
}

/** A folder name as words: `01-the-basics` is "The basics". */
function words(part: string): string {
  const text = part.replace(/^\d+[-_]/, "").replace(/[-_]/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
