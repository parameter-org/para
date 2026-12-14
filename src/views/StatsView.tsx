// Stats: the learner's numbers, all worked out from the log, for every course together or
// one at a time. Time, answers, accuracy, recall after a gap, the days studied, the reviews
// to come, and the weakest topics.

import { useEffect, useState } from "react";
import { explain, studyStats } from "../api";
import type { CourseStats, DayStats } from "../types";
import { ago, CoursePicker, minutes, percent, recallText, together } from "./shared";

const RANGES = [7, 30, 90] as const;

export function StatsView() {
  const [range, setRange] = useState<number>(30);
  const [course, setCourse] = useState<string | null>(null);
  const [all, setAll] = useState<CourseStats[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    studyStats(range).then(setAll, (reason) => setFailed(explain(reason)));
  }, [range]);

  if (failed) {
    return (
      <div className="view">
        <p className="error center">{failed}</p>
      </div>
    );
  }
  if (!all) return <div className="view" />;
  const stats = together(all.filter((one) => course == null || one.id === course));
  if (!stats) {
    return (
      <div className="view">
        <div className="work wide">
          <h1 className="prompt">Stats</h1>
          <p className="quiet">No course is in the library yet.</p>
        </div>
      </div>
    );
  }
  const sum = (pick: (day: DayStats) => number) => stats.days.reduce((total, day) => total + pick(day), 0);
  const answers = sum((day) => day.answers);
  const passed = sum((day) => day.passed);
  const recalls = sum((day) => day.recalls);
  const recalled = sum((day) => day.recalled);
  const studied = stats.days.filter((day) => day.answers > 0 || day.lessons > 0).length;
  const days = [...stats.days].reverse();
  const most = Math.max(1, ...days.map((day) => day.answers));
  const forecastMost = Math.max(1, ...stats.forecast);
  const weakest = stats.topics
    .filter((topic) => topic.answers >= 3)
    .sort((left, right) => left.passed / left.answers - right.passed / right.answers)
    .slice(0, 8);

  return (
    <div className="view">
      <div className="work wide">
        <h1 className="prompt">Stats</h1>
        <div className="toolbar">
          <CoursePicker courses={all} value={course} onChange={setCourse} />
          <div className="segmented" role="tablist" aria-label="Range">
            {RANGES.map((days) => (
              <button
                key={days}
                type="button"
                role="tab"
                aria-selected={range === days}
                className={range === days ? "on" : ""}
                onClick={() => setRange(days)}
              >
                {days} days
              </button>
            ))}
          </div>
        </div>

        <div className="tiles">
          <Tile value={minutes(sum((day) => day.seconds))} label="studied" />
          <Tile value={answers} label={`answers, ${sum((day) => day.lessons)} lessons read`} />
          <Tile value={percent(passed, answers)} label="answers right" />
          <Tile value={percent(recalled, recalls)} label={`recalled after a gap (${recalls})`} />
          <Tile value={`${stats.learned}/${stats.total}`} label="topics learned" />
          <Tile value={`${studied}/${range}`} label={`days studied, ${stats.streak} in a row`} />
        </div>

        <section className="panel">
          <header className="panel-head">
            <h2>Answers each day</h2>
            <span className="legend">
              <span className="key right" /> right <span className="key missed" /> missed
            </span>
          </header>
          <div className="chart" role="img" aria-label={`Answers each day over ${range} days`}>
            {days.map((day, index) => {
              const back = days.length - 1 - index;
              return (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: the days are a fixed row, told apart by position
                  key={index}
                  className="chart-bar"
                  title={`${dayLabel(back)}: ${day.answers} answers, ${day.passed} right, ${minutes(day.seconds)}`}
                >
                  <span className="missed" style={{ height: `${((day.answers - day.passed) / most) * 100}%` }} />
                  <span className="right" style={{ height: `${(day.passed / most) * 100}%` }} />
                </div>
              );
            })}
          </div>
          <div className="axis">
            <span>{dayLabel(days.length - 1)}</span>
            <span>today</span>
          </div>
        </section>

        <section className="panel">
          <header className="panel-head">
            <h2>Reviews coming due</h2>
            <span className="label">next 14 days</span>
          </header>
          <div className="chart forecast" role="img" aria-label="Reviews coming due each of the next 14 days">
            {stats.forecast.map((count, index) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: the days are a fixed row, told apart by position
                key={index}
                className="chart-bar"
                title={`${index === 0 ? "today" : `in ${index} days`}: ${count}`}
              >
                <span className="due" style={{ height: `${(count / forecastMost) * 100}%` }} />
                <span className="count">{count || ""}</span>
              </div>
            ))}
          </div>
          <div className="axis">
            <span>today</span>
            <span>in 13 days</span>
          </div>
        </section>

        <section className="panel">
          <header className="panel-head">
            <h2>Weakest topics</h2>
            <span className="label">three answers or more, all time</span>
          </header>
          {weakest.length ? (
            <table className="grid">
              <thead>
                <tr>
                  <th>Topic</th>
                  <th>Right</th>
                  <th>Recall now</th>
                  <th>Last answered</th>
                </tr>
              </thead>
              <tbody>
                {weakest.map((topic) => (
                  <tr key={topic.title}>
                    <td>{topic.title}</td>
                    <td>
                      {percent(topic.passed, topic.answers)} of {topic.answers}
                    </td>
                    <td>{recallText(topic.recall)}</td>
                    <td>{ago(topic.lastDays)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="quiet">Not enough answers yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function dayLabel(back: number): string {
  const day = new Date();
  day.setDate(day.getDate() - back);
  return day.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function Tile({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="tile">
      <span className="tile-value">{value}</span>
      <span className="tile-label">{label}</span>
    </div>
  );
}
