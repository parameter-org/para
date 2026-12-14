// Plans: what to study, as files. The course's own plans and the learner's are listed,
// one is studied by, and a new one can be written from a choice of topics.

import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useState } from "react";
import { explain, plansFolder, savePlan, studyBy } from "../api";
import type { CourseSnapshot, Mode, PlanSummary, QueueView } from "../types";
import { daysTo } from "./shared";

const ORIGIN: Record<string, string> = {
  course: "From the course",
  mine: "Yours",
  topic: "One topic",
};

export function Plans({
  course,
  plans,
  queue,
  onChanged,
  onStart,
}: {
  course: CourseSnapshot;
  plans: PlanSummary[];
  queue: QueueView | null;
  onChanged: () => void;
  onStart: () => void;
}) {
  const [writing, setWriting] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const active = queue?.plan?.id ?? null;
  const choose = (id: string | null) => {
    setFailed(null);
    studyBy(id).then(onChanged, (reason) => setFailed(explain(reason)));
  };
  // Practice of one topic is listed while it is the plan studied by.
  const listed = queue?.plan && queue.plan.origin === "topic" ? [queue.plan, ...plans] : plans;

  return (
    <div className="view">
      <div className="work wide">
        <h1 className="prompt">Plans</h1>
        <p className="quiet">
          A plan says what to study: some topics or questions, on the schedule or as practice, by a date. Plans are TOML
          files. A course can ship its own in its <code>plans</code> folder, and yours are kept in Para’s.
        </p>
        {failed ? (
          <p className="error" role="alert">
            {failed}
          </p>
        ) : null}

        <div className="plan-grid">
          <article className={active == null ? "plan-card on" : "plan-card"}>
            <header>
              <span className="label">Default</span>
              {active == null ? <span className="badge">Studying</span> : null}
            </header>
            <h2>The whole course</h2>
            <p className="quiet">Every topic, due reviews first, then new topics as their prerequisites are learned.</p>
            <p className="plan-facts">{course.topics.length} topics · schedule</p>
            <div className="plan-buttons">
              {active == null ? (
                <button type="button" className="primary" onClick={onStart}>
                  Start
                </button>
              ) : (
                <button type="button" onClick={() => choose(null)}>
                  Study by this
                </button>
              )}
            </div>
          </article>

          {listed.map((plan) => (
            <article key={plan.id} className={plan.id === active ? "plan-card on" : "plan-card"}>
              <header>
                <span className="label">{ORIGIN[plan.origin] ?? plan.origin}</span>
                {plan.id === active ? <span className="badge">Studying</span> : null}
              </header>
              <h2>{plan.title}</h2>
              {plan.description ? <p className="quiet">{plan.description}</p> : null}
              {plan.broken ? null : (
                <p className="plan-facts">
                  {plan.topics} topics · {plan.questions} questions ·{" "}
                  {plan.mode === "practice" ? "practice" : "schedule"}
                  {plan.until ? ` · ${untilWords(plan.until)}` : ""}
                </p>
              )}
              {plan.notes.map((note) => (
                <p key={note} className={plan.broken ? "error" : "plan-note"}>
                  {note}
                </p>
              ))}
              <div className="plan-buttons">
                {plan.id === active ? (
                  <button type="button" className="primary" onClick={onStart}>
                    Start
                  </button>
                ) : (
                  <button type="button" disabled={plan.broken} onClick={() => choose(plan.id)}>
                    Study by this
                  </button>
                )}
                {plan.path ? (
                  <button type="button" className="text" onClick={() => revealItemInDir(plan.path ?? "")}>
                    Show file
                  </button>
                ) : null}
              </div>
            </article>
          ))}
        </div>

        <div className="actions">
          {!writing ? (
            <button type="button" onClick={() => setWriting(true)}>
              New plan…
            </button>
          ) : null}
          <button
            type="button"
            className="text"
            onClick={() =>
              plansFolder().then(
                (folder) => revealItemInDir(folder),
                (reason) => setFailed(explain(reason)),
              )
            }
          >
            Open the plans folder
          </button>
        </div>

        {writing ? (
          <NewPlan
            course={course}
            onCancel={() => setWriting(false)}
            onSaved={() => {
              setWriting(false);
              onChanged();
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

function untilWords(date: string): string {
  const left = daysTo(date);
  if (left > 1) return `${left} days to ${date}`;
  if (left === 1) return `tomorrow, ${date}`;
  if (left === 0) return `today, ${date}`;
  return `ended ${date}`;
}

function NewPlan({ course, onCancel, onSaved }: { course: CourseSnapshot; onCancel: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState<Mode>("practice");
  const [until, setUntil] = useState("");
  const [perDay, setPerDay] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [prefer, setPrefer] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<string | null>(null);
  const toggle = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };
  const groups = new Map<string, typeof course.topics>();
  for (const topic of course.topics) groups.set(topic.group, [...(groups.get(topic.group) ?? []), topic]);

  async function save() {
    setFailed(null);
    try {
      await savePlan({
        title,
        description,
        mode,
        // Every topic chosen is every topic: the plan then names none.
        topics: chosen.size === course.topics.length ? [] : [...chosen],
        prefer: [...prefer],
        newPerDay: mode === "schedule" && perDay ? Number(perDay) : null,
        until: until || null,
      });
      onSaved();
    } catch (reason) {
      setFailed(explain(reason));
    }
  }

  return (
    <section className="panel form">
      <header className="panel-head">
        <h2>New plan</h2>
      </header>
      <label className="field-row">
        <span className="label">Title</span>
        <input
          className="field"
          value={title}
          placeholder="Midterm 1"
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="field-row">
        <span className="label">Description</span>
        <input className="field" value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>
      <div className="field-row">
        <span className="label">How</span>
        <div className="segmented">
          <button type="button" className={mode === "practice" ? "on" : ""} onClick={() => setMode("practice")}>
            Practice: every question, due or not
          </button>
          <button type="button" className={mode === "schedule" ? "on" : ""} onClick={() => setMode("schedule")}>
            Schedule: reviews when due, then new
          </button>
        </div>
      </div>
      <div className="field-row two">
        <label>
          <span className="label">By</span>
          <input className="field" type="date" value={until} onChange={(event) => setUntil(event.target.value)} />
        </label>
        {mode === "schedule" ? (
          <label>
            <span className="label">New topics a day</span>
            <input
              className="field"
              type="number"
              min={0}
              value={perDay}
              placeholder="no limit"
              onChange={(event) => setPerDay(event.target.value)}
            />
          </label>
        ) : null}
      </div>
      <div className="field-row">
        <span className="label">
          Topics ({chosen.size || "all"}) · ★ for priority
          <button type="button" className="text" onClick={() => setChosen(new Set(course.topics.map((t) => t.id)))}>
            All
          </button>
          <button type="button" className="text" onClick={() => setChosen(new Set())}>
            None
          </button>
        </span>
        <div className="pick-topics">
          {[...groups].map(([group, topics]) => (
            <fieldset key={group}>
              {group ? <legend>{group}</legend> : null}
              {topics.map((topic) => (
                <div key={topic.id} className="pick">
                  <label>
                    <input
                      type="checkbox"
                      checked={chosen.has(topic.id)}
                      onChange={() => setChosen(toggle(chosen, topic.id))}
                    />
                    {topic.title}
                  </label>
                  <button
                    type="button"
                    className={prefer.has(topic.id) ? "star on" : "star"}
                    aria-pressed={prefer.has(topic.id)}
                    title="Priority"
                    onClick={() => setPrefer(toggle(prefer, topic.id))}
                  >
                    {prefer.has(topic.id) ? "★" : "☆"}
                  </button>
                </div>
              ))}
            </fieldset>
          ))}
        </div>
      </div>
      {failed ? (
        <p className="error" role="alert">
          {failed}
        </p>
      ) : null}
      <div className="actions">
        <button type="button" className="primary" disabled={!title.trim()} onClick={save}>
          Save and study by it
        </button>
        <button type="button" className="text" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
