// What the views beside the session share: words for numbers, why a topic is queued, and
// the actions a topic offers wherever it appears.

import { useEffect, useRef, useState } from "react";
import { type TopicAction, topicAction } from "../api";
import type { CourseStats, CourseTopic, DayStats, Stats, Why } from "../types";

export const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");

export const recallText = (recall: number | null) => (recall == null ? "–" : `${Math.round(recall * 100)}%`);

/** A duration in seconds, as hours and minutes. */
export function minutes(seconds: number): string {
  const total = Math.round(seconds / 60);
  if (total < 60) return `${total} min`;
  return `${Math.floor(total / 60)} h ${total % 60} min`;
}

/** How long ago, from days. */
export function ago(days: number | null): string {
  if (days == null) return "never";
  if (days < 1 / 24) return "just now";
  if (days < 1) return `${Math.round(days * 24)} h ago`;
  if (days < 60) return `${Math.round(days)} d ago`;
  return `${Math.round(days / 30)} mo ago`;
}

/** Days until, said briefly. */
export function until(days: number | null): string {
  if (days == null) return "–";
  if (days <= 0) return "now";
  if (days < 1) return `${Math.max(1, Math.round(days * 24))} h`;
  if (days < 60) return `${Math.round(days)} d`;
  return `${Math.round(days / 30)} mo`;
}

/** Days from today to a `YYYY-MM-DD` date, by the learner's calendar. */
export function daysTo(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  const then = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((then.getTime() - today.getTime()) / 86_400_000);
}

/** Whether a list of course topics holds this one. */
export const holds = (list: CourseTopic[] | null | undefined, course: string, topic: string) =>
  (list ?? []).some((item) => item.course === course && item.topic === topic);

/** Several courses' numbers as one: each day, the forecast, and the totals added up. */
export function together(all: CourseStats[]): Stats | null {
  if (!all.length) return null;
  const length = Math.max(...all.map((one) => one.stats.days.length));
  const days: DayStats[] = Array.from({ length }, (_, index) => {
    const sum = (pick: (day: DayStats) => number) =>
      all.reduce((total, one) => total + (one.stats.days[index] ? pick(one.stats.days[index]) : 0), 0);
    return {
      seconds: sum((day) => day.seconds),
      answers: sum((day) => day.answers),
      passed: sum((day) => day.passed),
      lessons: sum((day) => day.lessons),
      started: sum((day) => day.started),
      recalls: sum((day) => day.recalls),
      recalled: sum((day) => day.recalled),
    };
  });
  const from = days[0]?.answers ? 0 : 1;
  let streak = 0;
  while (from + streak < days.length && days[from + streak].answers > 0) streak += 1;
  return {
    days,
    streak,
    forecast: Array.from({ length: 14 }, (_, index) =>
      all.reduce((total, one) => total + (one.stats.forecast[index] ?? 0), 0),
    ),
    topics: all.flatMap((one) =>
      one.stats.topics.map((topic) => ({ ...topic, title: `${topic.title} · ${one.title}` })),
    ),
    learned: all.reduce((total, one) => total + one.stats.learned, 0),
    total: all.reduce((total, one) => total + one.stats.total, 0),
  };
}

const WHY: Record<Why, string> = {
  pinned: "Next",
  continuing: "Learning",
  due: "Review",
  new: "New",
  practice: "Practice",
};

export function WhyBadge({ why }: { why: Why }) {
  return <span className={`badge why-${why}`}>{WHY[why]}</span>;
}

/** A small bar for a share from 0 to 1. */
export function Meter({ value, label }: { value: number | null; label: string }) {
  return (
    <span className="meter" role="img" aria-label={label}>
      <span style={{ width: `${Math.round((value ?? 0) * 100)}%` }} />
    </span>
  );
}

/** The actions a topic offers, wherever it is listed, behind one small button. */
export function TopicMenu({
  course,
  topic,
  preferred,
  pinned,
  aside,
  onPractise,
  onDone,
}: {
  course: string;
  topic: string;
  preferred: boolean;
  pinned: boolean;
  /** `suspended`, `skipped`, or null when it is in play. */
  aside: string | null;
  /** Practise only this topic, when it can be. */
  onPractise?: () => void;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event instanceof MouseEvent && box.current?.contains(event.target as Node)) return;
      if (event instanceof KeyboardEvent) event.preventDefault();
      setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close, true);
    };
  }, [open]);
  const act = (action: TopicAction) => () => {
    setOpen(false);
    topicAction(course, topic, action).then(onDone, onDone);
  };
  const items: [string, () => void][] = aside
    ? [["Bring back", act(aside === "suspended" ? "unsuspend" : "unskip")]]
    : [
        ...(onPractise
          ? ([
              [
                "Practise this topic",
                () => {
                  setOpen(false);
                  onPractise();
                },
              ],
            ] as [string, () => void][])
          : []),
        [pinned ? "Don't ask next" : "Ask next", act(pinned ? "unpin" : "pin")],
        [preferred ? "Remove priority" : "Give priority", act(preferred ? "unprefer" : "prefer")],
        ["Skip until tomorrow", act("skip")],
        ["Suspend", act("suspend")],
      ];
  return (
    <span className="menu" ref={box}>
      <button
        type="button"
        className="menu-button"
        aria-label="Topic actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        ⋯
      </button>
      {open ? (
        <span className="menu-list" role="menu">
          {items.map(([label, run]) => (
            <button key={label} type="button" role="menuitem" onClick={run}>
              {label}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}

/** A choice of one course, or every course. */
export function CoursePicker({
  courses,
  value,
  onChange,
  all = "Every course",
}: {
  courses: { id: string; title: string }[];
  value: string | null;
  onChange: (id: string | null) => void;
  all?: string;
}) {
  if (courses.length < 2) return null;
  return (
    <div className="segmented" role="tablist" aria-label="Course">
      <button
        type="button"
        role="tab"
        aria-selected={value == null}
        className={value == null ? "on" : ""}
        onClick={() => onChange(null)}
      >
        {all}
      </button>
      {courses.map((course) => (
        <button
          key={course.id}
          type="button"
          role="tab"
          aria-selected={value === course.id}
          className={value === course.id ? "on" : ""}
          onClick={() => onChange(course.id)}
        >
          {course.title}
        </button>
      ))}
    </div>
  );
}
