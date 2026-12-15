// A course's progress worked out from its topics: how many are learned and held, the
// learner's pace, when the course or a milestone should be done at that pace, and
// whether a milestone is on track. Pure, so it is tested on its own.

import type { MilestoneView, TopicCard } from "../types";

const DAY = 86_400;

export interface Pace {
  /** Topics learned a day, over the window. */
  perDay: number;
  /** Days in the window. */
  window: number;
}

/** Topics learned a day over the last `window` days, from when each was first learned. */
export function paceOver(topics: TopicCard[], now: number, window: number): number {
  const since = now - window * DAY;
  const learned = topics.filter((topic) => topic.learnedAt != null && topic.learnedAt > since).length;
  return learned / window;
}

export interface Projection {
  /** Seconds since the epoch, or null when there is no pace to project from. */
  at: number | null;
  /** Earliest and latest, from the faster and slower of two windows. */
  early: number | null;
  late: number | null;
  done: boolean;
}

/** When `remaining` more topics should be learned, at the learner's pace. Without two
 *  weeks of history, at `fallbackPerDay` new topics a day when the learner set one. */
export function project(
  topics: TopicCard[],
  remaining: number,
  now: number,
  fallbackPerDay: number | null,
): Projection {
  if (remaining <= 0) return { at: now, early: now, late: now, done: true };
  const recent = paceOver(topics, now, 14);
  const longer = paceOver(topics, now, 28);
  const rates = [recent, longer].filter((rate) => rate > 0);
  if (!rates.length) {
    if (!fallbackPerDay) return { at: null, early: null, late: null, done: false };
    const at = now + (remaining / fallbackPerDay) * DAY;
    return { at, early: at, late: at, done: false };
  }
  const when = (rate: number) => now + (remaining / rate) * DAY;
  return {
    at: when(recent > 0 ? recent : longer),
    early: when(Math.max(...rates)),
    late: when(Math.min(...rates)),
    done: false,
  };
}

export type Standing = "done" | "on-track" | "at-risk" | "off-track" | "unknown";

export interface MilestoneProgress {
  total: number;
  learned: number;
  /** For a Ready target: how many would be recalled well enough on the day, as memory stands. */
  ready: number | null;
  projection: Projection;
  standing: Standing;
  /** Days left until the milestone's date, from the start of today. */
  daysLeft: number;
  /** Topics a week it needs from now. */
  needsPerWeek: number;
}

/** Seconds since the epoch at the end of a `YYYY-MM-DD` day, in local time. */
export function endOfDay(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day, 23, 59, 59).getTime() / 1000;
}

/** How a milestone stands. At risk is a projection within three days either side of the
 *  date: close enough that a slow week loses it. */
export function milestoneProgress(
  milestone: MilestoneView,
  topics: TopicCard[],
  now: number,
  fallbackPerDay: number | null,
): MilestoneProgress {
  const held = new Set(milestone.holds);
  const mine = topics.filter((topic) => held.has(topic.id));
  const isDone = (topic: TopicCard) =>
    milestone.target === "covered" ? topic.answers > 0 && topic.successes > 0 : topic.learnedAt != null;
  const learned = mine.filter(isDone).length;
  const remaining = mine.length - learned;
  const by = endOfDay(milestone.by);
  const daysLeft = Math.max(0, Math.ceil((by - now) / DAY));
  const projection = project(topics, remaining, now, fallbackPerDay);
  // Ready asks more than learned: each held well enough on the day. Reviews in the two
  // weeks before are timed to it, so once all are learned it is on track until the day.
  const want = milestone.recall ?? 0.95;
  const ready =
    milestone.target === "ready"
      ? mine.filter((topic) => (milestone.recallOnDate[topic.id] ?? 0) >= want).length
      : null;
  let standing: Standing;
  if (remaining === 0 && (ready == null || ready === mine.length)) standing = "done";
  else if (remaining === 0) standing = daysLeft > 0 ? "on-track" : "off-track";
  else if (projection.at == null) standing = "unknown";
  else if (projection.at <= by - 3 * DAY) standing = "on-track";
  else if (projection.at <= by + 3 * DAY) standing = "at-risk";
  else standing = "off-track";
  return {
    total: mine.length,
    learned,
    ready,
    projection,
    standing,
    daysLeft,
    needsPerWeek: daysLeft > 0 ? (remaining / daysLeft) * 7 : remaining,
  };
}

/** A date as a person says it: "28 Jan", or "28 Jan 2028" outside this year. */
export function shortDate(seconds: number): string {
  const date = new Date(seconds * 1000);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** The layer of each topic in the prerequisite map: one past the deepest thing it needs. */
export function layers(topics: TopicCard[]): Map<string, number> {
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const depth = new Map<string, number>();
  const visit = (id: string, path: Set<string>): number => {
    const known = depth.get(id);
    if (known != null) return known;
    if (path.has(id)) return 0;
    path.add(id);
    const topic = byId.get(id);
    const below = (topic?.requires ?? []).filter((one) => byId.has(one)).map((one) => visit(one, path));
    path.delete(id);
    const mine = below.length ? Math.max(...below) + 1 : 0;
    depth.set(id, mine);
    return mine;
  };
  for (const topic of topics) visit(topic.id, new Set());
  return depth;
}
