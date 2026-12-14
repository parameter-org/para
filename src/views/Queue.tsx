// The queue: everything the person would be asked, across every course, in the order it
// would be asked, with what the learner can do to each topic, and what is set aside.

import { useState } from "react";
import type { QueueView } from "../types";
import { ago, CoursePicker, holds, recallText, TopicActions, WhyBadge } from "./shared";

export function Queue({ queue, onChanged }: { queue: QueueView | null; onChanged: () => void }) {
  const [course, setCourse] = useState<string | null>(null);
  if (!queue) return <div className="view" />;
  const practice = queue.plan?.mode === "practice";
  const courses = [
    ...new Map(queue.items.map((item) => [item.course, { id: item.course, title: item.courseTitle }])).values(),
  ];
  const several = courses.length > 1;
  const items = queue.items.filter((item) => course == null || item.course === course);
  // A topic appears once in the schedule; practice lists each question.
  const seen = new Set<string>();
  return (
    <div className="view">
      <div className="work wide">
        <h1 className="prompt">Queue</h1>
        <p className="quiet">
          What comes next, in order{queue.plan ? `, by the plan “${queue.plan.title}”` : ""}
          {several ? ", taking turns between your courses" : ""}. Answering one changes what follows: a topic you just
          answered waits a turn, and a miss keeps a topic close.
          {queue.newPerDay != null ? ` New topics today: ${queue.startedToday} of ${queue.newPerDay}.` : ""}
        </p>
        <div className="toolbar">
          <CoursePicker courses={courses} value={course} onChange={setCourse} />
        </div>

        <section className="panel">
          <header className="panel-head">
            <h2>Up next</h2>
            <span className="label">{items.length}</span>
          </header>
          {items.length ? (
            <ol className="rows numbered">
              {items.map((item) => {
                const key = `${item.course} ${item.topic}`;
                const first = !seen.has(key);
                seen.add(key);
                return (
                  <li key={`${key} ${item.question}`} className="row">
                    <WhyBadge why={item.why} />
                    <span className="row-title">
                      {item.title}
                      <span className="row-sub">
                        {several ? item.courseTitle : ""}
                        {several && practice ? " · " : ""}
                        {practice ? item.question : ""}
                      </span>
                    </span>
                    <span className="row-meta">
                      {item.recall != null ? `recall ${recallText(item.recall)}` : "not started"}
                      {practice ? ` · ${ago(item.lastAskedDays)}` : ""}
                    </span>
                    {first ? (
                      <TopicActions
                        course={item.course}
                        topic={item.topic}
                        preferred={holds(queue.prefer, item.course, item.topic)}
                        pinned={holds(queue.pinned ? [queue.pinned] : [], item.course, item.topic)}
                        aside={null}
                        onDone={onChanged}
                      />
                    ) : (
                      <span className="row-actions" />
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="quiet">Nothing to ask now.</p>
          )}
        </section>

        {queue.setAside.length ? (
          <section className="panel">
            <header className="panel-head">
              <h2>Set aside</h2>
              <span className="label">{queue.setAside.length}</span>
            </header>
            <ul className="rows">
              {queue.setAside.map((item) => (
                <li key={`${item.course} ${item.topic}`} className="row">
                  <span className="badge">{item.why === "suspended" ? "Suspended" : "Skipped"}</span>
                  <span className="row-title">
                    {item.title}
                    <span className="row-sub">{item.courseTitle}</span>
                  </span>
                  <span className="row-meta">
                    {item.until ? `until ${new Date(item.until * 1000).toLocaleString()}` : "until you bring it back"}
                  </span>
                  <TopicActions
                    course={item.course}
                    topic={item.topic}
                    preferred={false}
                    pinned={false}
                    aside={item.why}
                    onDone={onChanged}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
