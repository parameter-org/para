// The app around a course: a rail of places, and the place on show. Today is where a day
// starts; Study is the session; Queue, Topics, Plans, and Stats are what a learner looks at
// and changes between sessions. The platform key with 1 to 6 moves between them.

import { useCallback, useEffect, useState } from "react";
import { explain, planList, queueView, studyStats } from "./api";
import { Session } from "./Session";
import { modifierLabel } from "./text";
import type { CourseSnapshot, Diagnostic, PlanSummary, QueueView, Stats } from "./types";
import { Plans } from "./views/Plans";
import { Queue } from "./views/Queue";
import { StatsView } from "./views/StatsView";
import { Today } from "./views/Today";
import { Topics } from "./views/Topics";

export type Place = "today" | "study" | "queue" | "topics" | "plans" | "stats";

const PLACES: [Place, string][] = [
  ["today", "Today"],
  ["study", "Study"],
  ["queue", "Queue"],
  ["topics", "Topics"],
  ["plans", "Plans"],
  ["stats", "Stats"],
];

export function Shell({
  course,
  diagnostics,
  onRefresh,
  onLeave,
}: {
  course: CourseSnapshot;
  diagnostics: Diagnostic[];
  /** Re-read the course after an answer or a change to the queue. */
  onRefresh: () => Promise<void>;
  onLeave: () => void;
}) {
  const [place, setPlace] = useState<Place>("today");
  const [queue, setQueue] = useState<QueueView | null>(null);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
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

  // Whatever changed the queue may have changed the course's numbers too.
  const changed = useCallback(() => {
    void reload();
    void onRefresh();
  }, [onRefresh, reload]);

  // Coming back from a session, or to any place, shows the queue as it stands.
  useEffect(() => {
    if (place !== "study") void reload();
  }, [place, reload]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const index = Number(event.key) - 1;
      const found = PLACES[index];
      if (!found) return;
      event.preventDefault();
      setPlace(found[0]);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const plan = queue?.plan ?? null;
  return (
    <div className="shell">
      <nav className="rail" aria-label="Places">
        <div className="rail-course">
          <span className="label">Course</span>
          <strong title={course.title}>{course.title}</strong>
        </div>
        <ul>
          {PLACES.map(([value, label], index) => (
            <li key={value}>
              <button
                type="button"
                className={place === value ? "on" : ""}
                aria-current={place === value ? "page" : undefined}
                aria-keyshortcuts={`Meta+${index + 1} Control+${index + 1}`}
                data-place={value}
                onClick={() => setPlace(value)}
              >
                <span>{label}</span>
                {value === "queue" && queue ? <span className="count">{queue.items.length}</span> : null}
                <kbd>{`${mod}${index + 1}`}</kbd>
              </button>
            </li>
          ))}
        </ul>
        <div className="rail-foot">
          {plan ? (
            <button type="button" className="rail-plan" onClick={() => setPlace("plans")}>
              <span className="label">Plan</span>
              <span>{plan.title}</span>
            </button>
          ) : null}
          <button type="button" className="text" onClick={onLeave}>
            Change course
          </button>
        </div>
      </nav>

      <div className="place">
        {failed ? (
          <p className="banner" role="alert">
            {failed}
          </p>
        ) : null}
        {diagnostics.length && place === "today" ? (
          <ul className="report aside" aria-label="Course validation">
            {diagnostics.map((item) => (
              <li key={`${item.path} ${item.message}`}>
                <span className="kind">{item.severity}</span>
                {item.message}
                {item.path ? <span className="where">{item.path}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {place === "today" ? (
          <Today
            course={course}
            queue={queue}
            stats={stats}
            onStart={() => setPlace("study")}
            onPlans={() => setPlace("plans")}
            onQueue={() => setPlace("queue")}
          />
        ) : null}
        {place === "study" ? (
          <>
            <div className="study-strip">
              <button type="button" className="text" onClick={() => setPlace("today")}>
                ← Today
              </button>
              <span className="label">{plan ? plan.title : "The whole course"}</span>
            </div>
            <Session topics={course.topics} onLogged={onRefresh} />
          </>
        ) : null}
        {place === "queue" ? <Queue queue={queue} onChanged={changed} /> : null}
        {place === "topics" ? (
          <Topics
            course={course}
            queue={queue}
            onChanged={changed}
            onPractise={() => {
              changed();
              setPlace("study");
            }}
          />
        ) : null}
        {place === "plans" ? (
          <Plans course={course} plans={plans} queue={queue} onChanged={changed} onStart={() => setPlace("study")} />
        ) : null}
        {place === "stats" ? <StatsView /> : null}
      </div>
    </div>
  );
}
