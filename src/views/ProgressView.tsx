// A course's progress, after Linear's project overview: the numbers in a row, then topics
// learned over time against the course's size, carried forward at your pace to the expected
// finish, with each milestone a diamond on the way, and the milestones listed below.

import { useMemo, useState } from "react";
import type { MilestoneView, TopicCard } from "../types";
import { endOfDay, milestoneProgress, type Projection, paceOver, type Standing, shortDate } from "./progress";

const DAY = 86_400;

const STANDING: Record<Standing, string> = {
  done: "Done",
  "on-track": "On track",
  "at-risk": "At risk",
  "off-track": "Off track",
  unknown: "No pace yet",
};

export function ProgressView({
  topics,
  targetOf,
  now,
  finish,
  milestones,
  fallback,
  onMilestone,
}: {
  /** The topics in scope: every one but those set aside for later. */
  topics: TopicCard[];
  targetOf: (topic: string) => number;
  now: number;
  finish: Projection;
  milestones: MilestoneView[];
  fallback: number | null;
  onMilestone: (index: number) => void;
}) {
  const learned = topics.filter((topic) => topic.learnedAt != null);
  const held = learned.filter((topic) => (topic.recall ?? 0) >= targetOf(topic.id)).length;
  const started = topics.filter((topic) => topic.answers > 0 && topic.learnedAt == null).length;
  const pace = paceOver(topics, now, 14) * 7;
  const percent = topics.length ? Math.round((learned.length / topics.length) * 100) : 0;

  return (
    <div className="progress-view">
      <dl className="figures">
        <Figure name="Progress" value={`${percent}%`} />
        <Figure name="Learned" value={`${learned.length}`} sub={`of ${topics.length}`} />
        <Figure name="Held" value={`${held}`} sub={learned.length ? `of ${learned.length}` : undefined} />
        <Figure name="Learning" value={`${started}`} />
        <Figure name="Pace" value={pace ? pace.toFixed(pace >= 10 ? 0 : 1) : "–"} sub={pace ? "a week" : undefined} />
        <Figure
          name="Finish"
          value={finish.done ? "Done" : finish.at ? shortDate(finish.at) : "–"}
          sub={
            !finish.done && finish.early && finish.late && finish.late - finish.early > DAY
              ? `${shortDate(finish.early)} – ${shortDate(finish.late)}`
              : undefined
          }
        />
      </dl>

      <section className="chart-card">
        <header className="chart-card-head">
          <h2>Learned over time</h2>
          {learned.length ? (
            <div className="legend">
              <span className="swatch scope">Topics</span>
              <span className="swatch learned">Learned</span>
              <span className="swatch held">Held above target</span>
              {finish.at && !finish.done ? <span className="swatch projected">At your pace</span> : null}
            </div>
          ) : null}
        </header>
        {learned.length ? (
          <BurnUp topics={topics} targetOf={targetOf} now={now} finish={finish} milestones={milestones} />
        ) : (
          <div className="chart-none">
            <p>No topics learned yet</p>
            <span>Learned topics show here, with when you should finish at your pace.</span>
          </div>
        )}
      </section>

      {milestones.length ? (
        <section className="milestone-list">
          <h2>Milestones</h2>
          {milestones.map((milestone, index) => {
            const progress = milestoneProgress(milestone, topics, now, fallback);
            const fraction = progress.total ? progress.learned / progress.total : 0;
            return (
              <button
                type="button"
                key={`${milestone.title} ${milestone.by}`}
                className={`milestone-line standing-${progress.standing}`}
                onClick={() => onMilestone(index)}
              >
                <span className="diamond" aria-hidden="true" />
                <span className="milestone-line-title">{milestone.title}</span>
                <span className="milestone-line-date">{shortDate(endOfDay(milestone.by))}</span>
                <span className="milestone-line-bar" aria-hidden="true">
                  <span style={{ width: `${fraction * 100}%` }} />
                </span>
                <span className="milestone-line-percent">{Math.round(fraction * 100)}%</span>
                <span className="standing">{STANDING[progress.standing]}</span>
              </button>
            );
          })}
        </section>
      ) : null}
    </div>
  );
}

function Figure({ name, value, sub }: { name: string; value: string; sub?: string }) {
  return (
    <div className="figure">
      <dt>{name}</dt>
      <dd>
        {value}
        {sub ? <small> {sub}</small> : null}
      </dd>
    </div>
  );
}

/** Learned topics over time as a filled area under the course's size, carried forward. */
function BurnUp({
  topics,
  targetOf,
  now,
  finish,
  milestones,
}: {
  topics: TopicCard[];
  targetOf: (topic: string) => number;
  now: number;
  finish: Projection;
  milestones: MilestoneView[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 680;
  const height = 220;
  const pad = { left: 28, right: 16, top: 26, bottom: 24 };
  const scope = topics.length;
  const times = topics
    .flatMap((topic) => (topic.learnedAt == null ? [] : [topic.learnedAt]))
    .sort((left, right) => left - right);
  const start = Math.min(now - 14 * DAY, (times[0] ?? now) - DAY);
  const marks = milestones.map((milestone) => ({ title: milestone.title, at: endOfDay(milestone.by) }));
  const ahead = finish.done ? now : (finish.late ?? finish.at ?? now + 14 * DAY);
  const end = Math.max(now + 7 * DAY, ahead, ...marks.map((mark) => mark.at)) + 2 * DAY;
  const x = (at: number) => pad.left + ((at - start) / (end - start)) * (width - pad.left - pad.right);
  const y = (count: number) => pad.top + (1 - count / Math.max(1, scope)) * (height - pad.top - pad.bottom);
  const base = y(0);

  const days = useMemo(() => {
    const out: { at: number; learned: number; held: number | null }[] = [];
    for (let at = start; at <= now + 1; at += DAY) {
      const back = Math.round((now - at) / DAY);
      const learned = times.filter((when) => when <= at).length;
      const held =
        back < 30
          ? topics.filter((topic) => {
              const recall = topic.recent[topic.recent.length - 1 - back];
              return topic.learnedAt != null && topic.learnedAt <= at && recall != null && recall >= targetOf(topic.id);
            }).length
          : null;
      out.push({ at, learned, held });
    }
    return out;
  }, [now, start, targetOf, times, topics]);

  const steps = (values: { at: number; value: number }[]) =>
    values
      .map((point, index) => (index === 0 ? `M${x(point.at)} ${y(point.value)}` : `H${x(point.at)} V${y(point.value)}`))
      .join("");
  const learnedLine = steps(days.map((day) => ({ at: day.at, value: day.learned })));
  const learnedArea = `${learnedLine} H${x(now)} V${base} H${x(start)} Z`;
  const heldLine = steps(days.filter((day) => day.held != null).map((day) => ({ at: day.at, value: day.held ?? 0 })));
  const last = days[days.length - 1]?.learned ?? 0;
  const shown = hover == null ? null : days[hover];
  const months = monthTicks(start, end);

  return (
    <figure className="burnup">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Topics learned over time"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const at =
            start +
            ((((event.clientX - box.left) / box.width) * width - pad.left) / (width - pad.left - pad.right)) *
              (end - start);
          const index = Math.round((at - start) / DAY);
          setHover(index >= 0 && index < days.length ? index : null);
        }}
      >
        {/* The course's size: a band the learned area grows into. */}
        <rect
          className="scope-band"
          x={x(start)}
          y={y(scope)}
          width={x(end) - x(start)}
          height={base - y(scope)}
          rx={4}
        />
        <line className="scope-line" x1={x(start)} x2={x(end)} y1={y(scope)} y2={y(scope)} />
        <text className="axis" x={pad.left - 6} y={y(scope) + 3} textAnchor="end">
          {scope}
        </text>
        <text className="axis" x={pad.left - 6} y={base + 3} textAnchor="end">
          0
        </text>
        {months.map((tick) => (
          <g key={tick.at}>
            <line className="tick" x1={x(tick.at)} x2={x(tick.at)} y1={base} y2={base + 4} />
            <text className="axis" x={x(tick.at)} y={height - 6} textAnchor="middle">
              {tick.label}
            </text>
          </g>
        ))}
        <path className="learned-area" d={learnedArea} />
        <path className="learned-line" d={learnedLine} />
        {heldLine ? <path className="held-line" d={heldLine} /> : null}
        {finish.at && !finish.done ? (
          <>
            <path className="projected" d={`M${x(now)} ${y(last)} L${x(finish.at)} ${y(scope)}`} />
            <circle className="finish" cx={x(finish.at)} cy={y(scope)} r={4} />
          </>
        ) : null}
        <line className="today" x1={x(now)} x2={x(now)} y1={pad.top - 8} y2={base} />
        <text className="axis today-label" x={x(now)} y={pad.top - 12} textAnchor="middle">
          Today
        </text>
        {marks.map((mark) => (
          <g key={mark.title} className="mark">
            <line className="mark-line" x1={x(mark.at)} x2={x(mark.at)} y1={pad.top - 4} y2={base} />
            <rect
              className="mark-diamond"
              x={x(mark.at) - 4}
              y={pad.top - 8}
              width={8}
              height={8}
              transform={`rotate(45 ${x(mark.at)} ${pad.top - 4})`}
            />
            <title>{`${mark.title} · ${shortDate(mark.at)}`}</title>
          </g>
        ))}
        {shown ? (
          <g>
            <line className="cross" x1={x(shown.at)} x2={x(shown.at)} y1={pad.top} y2={base} />
            <circle className="dot" cx={x(shown.at)} cy={y(shown.learned)} r={4} />
          </g>
        ) : null}
      </svg>
      <figcaption className="chart-read">
        {shown
          ? `${shortDate(shown.at)} · ${shown.learned} learned${shown.held != null ? `, ${shown.held} held` : ""}`
          : " "}
      </figcaption>
    </figure>
  );
}

/** A tick at the start of each month in the range, or each week when the range is short. */
function monthTicks(start: number, end: number): { at: number; label: string }[] {
  const out: { at: number; label: string }[] = [];
  const span = end - start;
  if (span < 45 * DAY) {
    const first = new Date(start * 1000);
    first.setHours(0, 0, 0, 0);
    first.setDate(first.getDate() + ((8 - first.getDay()) % 7));
    for (let at = first.getTime() / 1000; at < end; at += 7 * DAY) out.push({ at, label: shortDate(at) });
    return out;
  }
  const date = new Date(start * 1000);
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  for (date.setMonth(date.getMonth() + 1); date.getTime() / 1000 < end; date.setMonth(date.getMonth() + 1)) {
    out.push({ at: date.getTime() / 1000, label: date.toLocaleDateString(undefined, { month: "short" }) });
  }
  return out;
}
