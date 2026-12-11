// The cards of a session, and what a card says about its attempt. Nothing here touches
// the screen, so all of it can be tested.

import { dueIn } from "./text";
import type { Outcome, Step, TopicCard } from "./types";

type Phase = "ask" | "rate" | "revealed" | "result";

interface LessonCard {
  id: string;
  kind: "lesson";
  step: Step;
}

export interface AskCard {
  id: string;
  kind: "ask";
  step: Step;
  phase: Phase;
  text: string;
  picked: string | null;
  outcome: Outcome | null;
  /** The lesson is open above the question. */
  lessonOpen: boolean;
  /** The course was re-read after this attempt, so the schedule on the card is current. */
  settled: boolean;
  /** When the question became the current card, from `performance.now()`. The answer's duration is from here. */
  askedAt: number | null;
}

interface EmptyCard {
  id: string;
  kind: "empty";
}

export type Card = LessonCard | AskCard | EmptyCard;

let serial = 0;
const uid = () => {
  serial += 1;
  return `card-${serial}`;
};

/** The cards for the scheduler's next piece: a lesson when the topic is new, then the question. */
export function cardsFor(next: Step | null): Card[] {
  if (!next) return [{ id: uid(), kind: "empty" }];
  const ask: AskCard = {
    id: uid(),
    kind: "ask",
    step: next,
    phase: "ask",
    text: "",
    picked: null,
    outcome: null,
    lessonOpen: false,
    settled: false,
    askedAt: null,
  };
  return next.showLesson && next.hasLesson ? [{ id: uid(), kind: "lesson", step: next }, ask] : [ask];
}

export function same(left: string, right: string): boolean {
  const fold = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
  return fold(left) === fold(right);
}

/** What to say about a graded answer. A score between 0 and 1 is shown as a percentage. */
export function verdict(outcome: Outcome): { word: string; tone: "met" | "part" | "miss" } {
  if (outcome.correct === true) return { word: "Correct", tone: "met" };
  if (outcome.correct === false) return { word: "Missed", tone: "miss" };
  const score = outcome.score ?? 0;
  const percent = `${Math.round(score * 100)}%`;
  if (outcome.passed) return { word: score >= 1 ? "Got it" : `Passed, ${percent}`, tone: "met" };
  return score > 0 ? { word: `${percent}, not enough to pass`, tone: "part" } : { word: "Missed", tone: "miss" };
}

/** Counted successes after this card. A counted success adds one, and a logged miss takes the latest one back. */
export function progressOf(card: AskCard): number {
  const passed = card.phase === "result" && card.outcome?.logged ? card.outcome.passed : null;
  const change = passed == null ? 0 : passed ? 1 : -1;
  return Math.max(0, Math.min(card.step.passes, card.step.successes + change));
}

/** What the attempt on this card did to the schedule, in a sentence or two. */
export function scheduleNote(card: AskCard, topics: TopicCard[]): string {
  const outcome = card.outcome;
  if (!outcome?.logged) return "";
  const { passes } = card.step;
  const due = card.settled ? (topics.find((topic) => topic.id === card.step.topic)?.dueInDays ?? null) : null;
  const recalled = outcome.passed === true;
  let note = "";
  if (card.step.kind === "teach") {
    const done = progressOf(card);
    if (done >= passes) note = due != null && due > 0 ? `Learned. Back for review ${dueIn(due)}.` : "Learned.";
    else if (recalled) {
      note =
        done === passes - 1
          ? "One more correct answer and this is learned."
          : `${passes - done} more correct answers to learn this.`;
    } else
      note =
        card.step.successes > 0 ? "A miss takes back one correct answer." : `${passes} correct answers to learn this.`;
  } else if (due != null) {
    note = due > 0 ? `Next review ${dueIn(due)}.` : "Still due. It will come around again.";
  }
  return note.trim();
}
