// The course page's charts, drawn as SVG: a topic's recall in a sparkline and in full,
// the course over time, and its prerequisite map. Thin marks, a quiet grid, the value on
// hover, and text in the page's own inks.

import { useMemo, useState } from "react";
import type { TopicCard, TopicHistory } from "../types";
import { layers, shortDate } from "./progress";

const DAY = 86_400;

/** Recall over the last 30 days, as a line in the row of a topic. */
export function Sparkline({ values, target }: { values: (number | null)[]; target: number }) {
  const points = values.map((value, index) => (value == null ? null : ([index, value] as const)));
  const first = points.findIndex((point) => point != null);
  if (first < 0) return <span className="spark empty" aria-hidden="true" />;
  const width = 64;
  const height = 18;
  const x = (index: number) => (index / (values.length - 1)) * (width - 2) + 1;
  const y = (value: number) => height - 2 - value * (height - 4);
  const path = points
    .slice(first)
    .map((point, index) =>
      point ? `${index === 0 ? "M" : "L"}${x(point[0]).toFixed(1)} ${y(point[1]).toFixed(1)}` : "",
    )
    .join("");
  const last = values[values.length - 1] ?? 0;
  return (
    <svg className={last < target ? "spark low" : "spark"} width={width} height={height} aria-hidden="true">
      <line className="spark-target" x1={0} x2={width} y1={y(target)} y2={y(target)} />
      <path d={path} />
    </svg>
  );
}

/** A topic's recall since its first answer, falling between answers and jumping at each,
 *  carried forward to its next review. */
export function RetentionCurve({ history }: { history: TopicHistory }) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 320;
  const height = 150;
  const pad = { left: 30, right: 8, top: 10, bottom: 22 };
  const start = history.curve[0]?.at ?? history.now;
  const span = Math.max(DAY, history.until - start);
  const x = (at: number) => pad.left + ((at - start) / span) * (width - pad.left - pad.right);
  const y = (recall: number) => pad.top + (1 - recall) * (height - pad.top - pad.bottom);
  const past = history.curve.filter((point) => point.at <= history.now);
  const ahead = history.curve.filter((point) => point.at >= history.now);
  const line = (points: typeof history.curve) =>
    points
      .map((point, index) => `${index ? "L" : "M"}${x(point.at).toFixed(1)} ${y(point.recall).toFixed(1)}`)
      .join("");
  const shown = hover == null ? null : history.curve[hover];
  if (!history.curve.length) return <p className="chart-empty">No answers yet</p>;
  return (
    <figure className="curve">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Recall over time"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const at =
            start +
            ((((event.clientX - box.left) / box.width) * width - pad.left) / (width - pad.left - pad.right)) * span;
          let best = 0;
          history.curve.forEach((point, index) => {
            if (Math.abs(point.at - at) < Math.abs(history.curve[best].at - at)) best = index;
          });
          setHover(best);
        }}
      >
        {[0, 0.5, 1].map((value) => (
          <g key={value}>
            <line className="grid" x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)} />
            <text className="axis" x={pad.left - 6} y={y(value) + 3} textAnchor="end">
              {value * 100}%
            </text>
          </g>
        ))}
        <line className="target" x1={pad.left} x2={width - pad.right} y1={y(history.target)} y2={y(history.target)} />
        <line className="now" x1={x(history.now)} x2={x(history.now)} y1={pad.top} y2={height - pad.bottom} />
        <path className="past" d={line(past)} />
        <path className="ahead" d={line(ahead)} />
        {history.answers.map((answer) => (
          <circle
            key={answer.at}
            className={answer.recalled ? "mark" : "mark missed"}
            cx={x(answer.at)}
            cy={y(1)}
            r={4}
          />
        ))}
        <text className="axis" x={pad.left} y={height - 6}>
          {shortDate(start)}
        </text>
        <text className="axis" x={x(history.now)} y={height - 6} textAnchor="middle">
          Now
        </text>
        <text className="axis" x={width - pad.right} y={height - 6} textAnchor="end">
          {shortDate(history.until)}
        </text>
        {shown ? (
          <g>
            <line className="cross" x1={x(shown.at)} x2={x(shown.at)} y1={pad.top} y2={height - pad.bottom} />
            <circle className="dot" cx={x(shown.at)} cy={y(shown.recall)} r={4} />
          </g>
        ) : null}
      </svg>
      <figcaption className="chart-read">
        {shown
          ? `${shortDate(shown.at)} · ${Math.round(shown.recall * 100)}%`
          : "Dots are answers; hollow ones were missed. The faint line is your target."}
      </figcaption>
    </figure>
  );
}

/** The course over time: topics learned, and those still held above target, against the
 *  course's size, with the learned line carried forward to the expected finish. */
export function TimelineChart({
  topics,
  target,
  now,
  finish,
  milestones,
}: {
  topics: TopicCard[];
  target: number;
  now: number;
  finish: number | null;
  milestones: { title: string; at: number }[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 640;
  const height = 220;
  const pad = { left: 32, right: 12, top: 14, bottom: 26 };
  const scope = topics.length;
  const learnedTimes = topics
    .flatMap((topic) => (topic.learnedAt == null ? [] : [topic.learnedAt]))
    .sort((a, b) => a - b);
  const start = Math.min(now - 29 * DAY, learnedTimes[0] ?? now);
  const end = Math.max(now + 7 * DAY, finish ?? 0, ...milestones.map((one) => one.at)) + 2 * DAY;
  const x = (at: number) => pad.left + ((at - start) / (end - start)) * (width - pad.left - pad.right);
  const y = (count: number) => pad.top + (1 - count / Math.max(1, scope)) * (height - pad.top - pad.bottom);

  // One sample a day, from the start to now.
  const days = useMemo(() => {
    const out: { at: number; learned: number; held: number | null }[] = [];
    for (let at = start; at <= now; at += DAY) {
      const back = Math.round((now - at) / DAY);
      const learned = learnedTimes.filter((when) => when <= at).length;
      const held =
        back < 30
          ? topics.filter((topic) => {
              const recall = topic.recent[topic.recent.length - 1 - back];
              return topic.learnedAt != null && topic.learnedAt <= at && recall != null && recall >= target;
            }).length
          : null;
      out.push({ at, learned, held });
    }
    return out;
  }, [learnedTimes, now, start, target, topics]);

  const step = (values: { at: number; value: number }[]) =>
    values.map((point, index) => `${index ? "L" : "M"}${x(point.at).toFixed(1)} ${y(point.value).toFixed(1)}`).join("");
  const learnedPath = step(days.map((day) => ({ at: day.at, value: day.learned })));
  const heldPath = step(days.filter((day) => day.held != null).map((day) => ({ at: day.at, value: day.held ?? 0 })));
  const nowLearned = days[days.length - 1]?.learned ?? 0;
  const shown = hover == null ? null : days[hover];
  const ticks = [0, Math.round(scope / 2), scope].filter((value, index, all) => all.indexOf(value) === index);

  return (
    <figure className="timeline">
      <div className="legend">
        <span className="swatch scope">Topics</span>
        <span className="swatch learned">Learned</span>
        <span className="swatch held">Held above target</span>
        {finish ? <span className="swatch projected">At your pace</span> : null}
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Learned topics over time"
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
        {ticks.map((value) => (
          <g key={value}>
            <line className="grid" x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)} />
            <text className="axis" x={pad.left - 6} y={y(value) + 3} textAnchor="end">
              {value}
            </text>
          </g>
        ))}
        <line className="scope" x1={pad.left} x2={width - pad.right} y1={y(scope)} y2={y(scope)} />
        {milestones.map((milestone) => (
          <g key={milestone.title}>
            <line
              className="milestone"
              x1={x(milestone.at)}
              x2={x(milestone.at)}
              y1={pad.top}
              y2={height - pad.bottom}
            />
            <text className="axis label" x={x(milestone.at) + 4} y={pad.top + 10}>
              {milestone.title}
            </text>
          </g>
        ))}
        <line className="now" x1={x(now)} x2={x(now)} y1={pad.top} y2={height - pad.bottom} />
        <path className="held" d={heldPath} />
        <path className="learned" d={learnedPath} />
        {finish ? <path className="projected" d={`M${x(now)} ${y(nowLearned)}L${x(finish)} ${y(scope)}`} /> : null}
        {finish ? <circle className="finish" cx={x(finish)} cy={y(scope)} r={4} /> : null}
        <text className="axis" x={pad.left} y={height - 8}>
          {shortDate(start)}
        </text>
        <text className="axis" x={x(now)} y={height - 8} textAnchor="middle">
          Today
        </text>
        <text className="axis" x={width - pad.right} y={height - 8} textAnchor="end">
          {shortDate(end)}
        </text>
        {shown ? (
          <g>
            <line className="cross" x1={x(shown.at)} x2={x(shown.at)} y1={pad.top} y2={height - pad.bottom} />
            <circle className="dot learned" cx={x(shown.at)} cy={y(shown.learned)} r={4} />
          </g>
        ) : null}
      </svg>
      <figcaption className="chart-read">
        {shown
          ? `${shortDate(shown.at)} · ${shown.learned} learned${shown.held != null ? `, ${shown.held} held` : ""}`
          : `${nowLearned} of ${scope} learned`}
      </figcaption>
    </figure>
  );
}

/** The prerequisite map: a topic to the right of what it needs, coloured by where it stands. */
export function PrereqMap({
  topics,
  later,
  selected,
  onSelect,
}: {
  topics: TopicCard[];
  later: Set<string>;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const depth = useMemo(() => layers(topics), [topics]);
  const columns = new Map<number, TopicCard[]>();
  for (const topic of topics) {
    const column = depth.get(topic.id) ?? 0;
    columns.set(column, [...(columns.get(column) ?? []), topic]);
  }
  const nodeWidth = 168;
  const nodeHeight = 34;
  const gapX = 56;
  const gapY = 14;
  const place = new Map<string, { x: number; y: number }>();
  for (const [column, list] of columns) {
    for (const [row, topic] of list.entries()) {
      place.set(topic.id, { x: column * (nodeWidth + gapX), y: row * (nodeHeight + gapY) });
    }
  }
  const width = Math.max(1, columns.size) * (nodeWidth + gapX) - gapX + 2;
  const height = Math.max(...[...columns.values()].map((list) => list.length)) * (nodeHeight + gapY) - gapY + 2;

  // What the hovered topic needs, all the way down, and what it unlocks.
  const chain = useMemo(() => {
    if (!hover) return new Set<string>();
    const byId = new Map(topics.map((topic) => [topic.id, topic]));
    const lit = new Set<string>([hover]);
    const down = (id: string) => {
      for (const need of byId.get(id)?.requires ?? []) {
        if (!lit.has(need)) {
          lit.add(need);
          down(need);
        }
      }
    };
    down(hover);
    for (const topic of topics) if (topic.requires.includes(hover)) lit.add(topic.id);
    return lit;
  }, [hover, topics]);

  return (
    <div className="map-scroll">
      <div className="legend">
        <span className="swatch state-retained">Learned</span>
        <span className="swatch state-learning">Learning</span>
        <span className="swatch state-new">Ready</span>
        <span className="swatch state-locked">Locked</span>
        <span className="swatch state-later">Later</span>
      </div>
      <svg width={width} height={height} className="map" role="img" aria-label="Prerequisites">
        {topics.flatMap((topic) =>
          topic.requires
            .filter((need) => place.has(need))
            .map((need) => {
              const from = place.get(need) as { x: number; y: number };
              const to = place.get(topic.id) as { x: number; y: number };
              const x1 = from.x + nodeWidth;
              const y1 = from.y + nodeHeight / 2;
              const x2 = to.x;
              const y2 = to.y + nodeHeight / 2;
              const mid = (x1 + x2) / 2;
              const lit = chain.has(topic.id) && chain.has(need);
              return (
                <path
                  key={`${need} ${topic.id}`}
                  className={lit ? "edge lit" : "edge"}
                  d={`M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`}
                />
              );
            }),
        )}
        {topics.map((topic) => {
          const at = place.get(topic.id) as { x: number; y: number };
          const state = later.has(topic.id) ? "later" : topic.status === "due" ? "retained" : topic.status;
          const dim = hover != null && !chain.has(topic.id);
          return (
            <g
              key={topic.id}
              className={`node state-${state}${selected === topic.id ? " on" : ""}${dim ? " dim" : ""}`}
              transform={`translate(${at.x + 1} ${at.y + 1})`}
              onMouseEnter={() => setHover(topic.id)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onSelect(topic.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter") onSelect(topic.id);
              }}
              role="button"
              tabIndex={0}
              aria-label={topic.title}
            >
              <rect width={nodeWidth} height={nodeHeight} rx={8} />
              <circle cx={14} cy={nodeHeight / 2} r={4} />
              <text x={26} y={nodeHeight / 2 + 4}>
                {topic.title.length > 22 ? `${topic.title.slice(0, 21)}…` : topic.title}
              </text>
              <title>{topic.title}</title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
