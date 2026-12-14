// The app around the person's courses: a rail of places, and the place on show. Today is
// where a day starts; Study is the session, across every course; Queue, Topics, Plans,
// Stats, and Library are what a learner looks at and changes between sessions. The
// platform key with 1 to 7 moves between them, and with \ hides or shows the rail.

import { useCallback, useEffect, useState } from "react";
import { explain, planList, queueView, studyStats } from "./api";
import { Session } from "./Session";
import { modifierLabel } from "./text";
import type { CourseEntry, CourseStats, CourseView, PlanSummary, QueueView } from "./types";
import { Library } from "./views/Library";
import { Plans } from "./views/Plans";
import { Queue } from "./views/Queue";
import { StatsView } from "./views/StatsView";
import { Today } from "./views/Today";
import { Topics } from "./views/Topics";

export type Place = "today" | "study" | "queue" | "topics" | "plans" | "stats" | "library";

const PLACES: [Place, string][] = [
  ["today", "Today"],
  ["study", "Study"],
  ["queue", "Queue"],
  ["topics", "Topics"],
  ["plans", "Plans"],
  ["stats", "Stats"],
  ["library", "Library"],
];

const RAIL = "para.rail";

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
  const [place, setPlace] = useState<Place>(courses.length ? "today" : "library");
  const [rail, setRail] = useState(() => localStorage.getItem(RAIL) !== "hidden");
  const [queue, setQueue] = useState<QueueView | null>(null);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [stats, setStats] = useState<CourseStats[]>([]);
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

  // Whatever changed the queue may have changed the courses' numbers too.
  const changed = useCallback(() => {
    void reload();
    void onRefresh();
  }, [onRefresh, reload]);

  // Coming back from a session, or to any place, shows the queue as it stands.
  useEffect(() => {
    if (place !== "study") void reload();
  }, [place, reload]);

  const toggleRail = useCallback(() => {
    setRail((shown) => {
      localStorage.setItem(RAIL, shown ? "hidden" : "shown");
      return !shown;
    });
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key === "\\") {
        event.preventDefault();
        toggleRail();
        return;
      }
      const found = PLACES[Number(event.key) - 1];
      if (!found) return;
      event.preventDefault();
      setPlace(found[0]);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleRail]);

  const plan = queue?.plan ?? null;
  const go = (to: Place) => () => setPlace(to);
  return (
    <div className={rail ? "shell" : "shell rail-hidden"}>
      <nav className="rail" aria-label="Places" aria-hidden={!rail} inert={!rail}>
        <div className="rail-head">
          <span className="label">Para</span>
          <button
            type="button"
            className="text rail-toggle"
            title={`Hide the sidebar (${mod}\\)`}
            aria-keyshortcuts="Meta+Backslash Control+Backslash"
            onClick={toggleRail}
          >
            ⟨
          </button>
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
                {value === "library" ? <span className="count">{courses.length}</span> : null}
                <kbd>{`${mod}${index + 1}`}</kbd>
              </button>
            </li>
          ))}
        </ul>
        <div className="rail-foot">
          <button type="button" className="rail-plan" onClick={go("plans")}>
            <span className="label">Studying</span>
            <span>{plan ? plan.title : "Every course"}</span>
          </button>
        </div>
      </nav>

      <div className="place">
        {!rail ? (
          <button
            type="button"
            className="text rail-show"
            title={`Show the sidebar (${mod}\\)`}
            data-place-menu
            onClick={toggleRail}
          >
            ☰
          </button>
        ) : null}
        {failed ? (
          <p className="banner" role="alert">
            {failed}
          </p>
        ) : null}
        {place === "today" ? (
          <Today
            courses={courses}
            queue={queue}
            stats={stats}
            onStart={go("study")}
            onPlans={go("plans")}
            onQueue={go("queue")}
            onLibrary={go("library")}
          />
        ) : null}
        {place === "study" ? (
          <>
            <div className="study-strip">
              <button type="button" className="text" onClick={go("today")}>
                ← Today
              </button>
              <span className="label">{plan ? plan.title : "Every course"}</span>
            </div>
            <Session courses={courses} onLogged={onRefresh} />
          </>
        ) : null}
        {place === "queue" ? <Queue queue={queue} onChanged={changed} /> : null}
        {place === "topics" ? (
          <Topics
            courses={courses}
            queue={queue}
            onChanged={changed}
            onPractise={() => {
              changed();
              setPlace("study");
            }}
          />
        ) : null}
        {place === "plans" ? (
          <Plans courses={courses} plans={plans} queue={queue} onChanged={changed} onStart={go("study")} />
        ) : null}
        {place === "stats" ? <StatsView /> : null}
        {place === "library" ? <Library entries={entries} courses={courses} onChanged={onLibraryChanged} /> : null}
      </div>
    </div>
  );
}
