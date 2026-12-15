// What opens over Home: a course's outline, and the whole queue. Each lists topics the
// same way: a dot for where it stands, its title, and a small menu of what can be done to it.

import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { explain, libraryRemove, studyBy } from "../api";
import type { CourseEntry, CourseView, QueueView, Status, TopicCard } from "../types";
import { Problems } from "./Home";
import { ago, holds, recallText, TopicMenu, until } from "./shared";

const STATUS: Record<Status, string> = {
  locked: "Locked",
  new: "New",
  learning: "Learning",
  due: "Due",
  retained: "Learned",
};

/** A sheet over the page, with a title and a way out. Escape closes it too. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet-bar">
        <button type="button" className="link" onClick={onClose}>
          ← Back
        </button>
      </div>
      <div className="view">
        <div className="home-column">{children}</div>
      </div>
    </div>
  );
}

export function CourseSheet({
  entry,
  course,
  queue,
  onClose,
  onChanged,
  onStudy,
  onLibraryChanged,
}: {
  entry: CourseEntry;
  course: CourseView | null;
  queue: QueueView | null;
  onClose: () => void;
  onChanged: () => void;
  /** Start a session, after the plan changed. */
  onStudy: () => void;
  onLibraryChanged: () => void;
}) {
  const topics = course?.topics ?? [];
  const learned = topics.filter((topic) => topic.dueInDays != null).length;
  const groups = new Map<string, TopicCard[]>();
  for (const topic of topics) groups.set(topic.group, [...(groups.get(topic.group) ?? []), topic]);
  const study = (id: string) =>
    studyBy(id).then(() => {
      onChanged();
      onStudy();
    });
  const asideOf = (topic: string) =>
    queue?.setAside.find((item) => item.course === entry.id && item.topic === topic)?.why ?? null;

  return (
    <Sheet title={entry.title} onClose={onClose}>
      <h1 className="sheet-title">{entry.title}</h1>
      <p className="sheet-sub">{entry.open ? `${learned}/${topics.length}` : null}</p>
      {entry.open ? (
        <div className="sheet-actions">
          <button type="button" className="primary" onClick={() => study(`only/${entry.id}`)}>
            Study
          </button>
        </div>
      ) : (
        <Problems title="Problems" items={entry.diagnostics} />
      )}

      {[...groups].map(([group, list]) => (
        <section key={group} className="outline">
          {group ? <h2>{group}</h2> : null}
          <ol>
            {list.map((topic) => {
              const aside = asideOf(topic.id);
              return (
                <li key={topic.id} className={topic.status === "locked" ? "outline-row locked" : "outline-row"}>
                  <span
                    className={`dot status-${aside ? "aside" : topic.status}`}
                    title={aside ?? STATUS[topic.status]}
                  />
                  <span className="outline-title">
                    {holds(queue?.prefer, entry.id, topic.id) ? <span title="Priority">★ </span> : null}
                    {topic.title}
                  </span>
                  <span className="outline-meta">
                    {aside
                      ? aside === "suspended"
                        ? "Suspended"
                        : "Skipped"
                      : topic.status === "locked"
                        ? "Locked"
                        : topic.dueInDays != null
                          ? topic.dueInDays <= 0
                            ? "Due"
                            : until(topic.dueInDays)
                          : topic.answers
                            ? "Learning"
                            : "New"}
                  </span>
                  {topic.status !== "locked" ? (
                    <TopicMenu
                      course={entry.id}
                      topic={topic.id}
                      preferred={holds(queue?.prefer, entry.id, topic.id)}
                      pinned={holds(queue?.pinned ? [queue.pinned] : [], entry.id, topic.id)}
                      aside={aside}
                      onPractise={() => study(`topic/${entry.id}/${topic.id}`)}
                      onDone={onChanged}
                    />
                  ) : (
                    <span className="menu-spacer" />
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      <footer className="sheet-foot">
        <button type="button" className="link quiet-link" onClick={() => revealItemInDir(entry.root)}>
          Show folder
        </button>
        <button
          type="button"
          className="link quiet-link"
          onClick={() =>
            libraryRemove(entry.id, entry.root).then(onLibraryChanged, (reason) => window.alert(explain(reason)))
          }
        >
          Remove
        </button>
      </footer>
    </Sheet>
  );
}

export function QueueSheet({
  queue,
  onClose,
  onChanged,
}: {
  queue: QueueView | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const items = queue?.items ?? [];
  const practice = queue?.plan?.mode === "practice";
  const courses = new Set(items.map((item) => item.course));
  const seen = new Set<string>();
  return (
    <Sheet title="Queue" onClose={onClose}>
      <h1 className="sheet-title">Queue</h1>
      <ol className="outline queue-list">
        {items.map((item) => {
          const key = `${item.course} ${item.topic}`;
          const first = !seen.has(key);
          seen.add(key);
          if (!practice && !first) return null;
          return (
            <li key={`${key} ${item.question}`} className="outline-row">
              <span className={`dot why-${item.why}`} title={item.why} />
              <span className="outline-title">
                {item.title}
                {courses.size > 1 ? <span className="outline-course">{item.courseTitle}</span> : null}
              </span>
              <span className="outline-meta">
                {item.why === "new"
                  ? "New"
                  : item.why === "practice"
                    ? ago(item.lastAskedDays)
                    : recallText(item.recall)}
              </span>
              {first ? (
                <TopicMenu
                  course={item.course}
                  topic={item.topic}
                  preferred={holds(queue?.prefer, item.course, item.topic)}
                  pinned={holds(queue?.pinned ? [queue.pinned] : [], item.course, item.topic)}
                  aside={null}
                  onDone={onChanged}
                />
              ) : (
                <span className="menu-spacer" />
              )}
            </li>
          );
        })}
      </ol>
      {!items.length ? <p className="sheet-sub">Empty</p> : null}
      {queue?.setAside.length ? (
        <section className="outline">
          <h2>Set aside</h2>
          <ol>
            {queue.setAside.map((item) => (
              <li key={`${item.course} ${item.topic}`} className="outline-row">
                <span className="dot status-aside" />
                <span className="outline-title">
                  {item.title}
                  <span className="outline-course">{item.courseTitle}</span>
                </span>
                <span className="outline-meta">{item.why === "suspended" ? "Suspended" : "Skipped"}</span>
                <TopicMenu
                  course={item.course}
                  topic={item.topic}
                  preferred={false}
                  pinned={false}
                  aside={item.why}
                  onDone={onChanged}
                />
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </Sheet>
  );
}
