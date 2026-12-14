// What the views beside the session share: words for numbers, why a topic is queued, and
// the actions a topic offers wherever it appears.

import { type TopicAction, topicAction } from "../api";
import type { Why } from "../types";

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

/** The actions a topic offers, wherever it is listed. */
export function TopicActions({
  topic,
  preferred,
  pinned,
  aside,
  onDone,
}: {
  topic: string;
  preferred: boolean;
  pinned: boolean;
  /** `suspended`, `skipped`, or null when it is in play. */
  aside: string | null;
  onDone: () => void;
}) {
  const act = (action: TopicAction) => () => {
    topicAction(topic, action).then(onDone, onDone);
  };
  if (aside) {
    return (
      <span className="row-actions">
        <button type="button" className="chip" onClick={act(aside === "suspended" ? "unsuspend" : "unskip")}>
          Bring back
        </button>
      </span>
    );
  }
  return (
    <span className="row-actions">
      <button
        type="button"
        className={pinned ? "chip on" : "chip"}
        title="Ask this topic next"
        onClick={act(pinned ? "unpin" : "pin")}
      >
        {pinned ? "Next ✓" : "Next"}
      </button>
      <button
        type="button"
        className={preferred ? "chip on" : "chip"}
        title="Ask this topic before others"
        aria-pressed={preferred}
        onClick={act(preferred ? "unprefer" : "prefer")}
      >
        {preferred ? "★ Priority" : "☆ Priority"}
      </button>
      <button type="button" className="chip" title="Leave this topic out until tomorrow" onClick={act("skip")}>
        Skip today
      </button>
      <button
        type="button"
        className="chip"
        title="Leave this topic out until you bring it back"
        onClick={act("suspend")}
      >
        Suspend
      </button>
    </span>
  );
}
