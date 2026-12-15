import { expect, test } from "vitest";
import { type AskCard, cardsFor, progressOf, scheduleNote, verdict } from "./cards";
import type { CourseStep, Outcome, TopicCard } from "./types";

const step: CourseStep = {
  course: "abc123",
  courseTitle: "Intervals",
  kind: "teach",
  showLesson: true,
  hasLesson: true,
  topic: "fifth",
  title: "The fifth",
  lessonPath: "src/fifth/topic.mdx",
  questionId: "fifth/01",
  promptPath: "src/fifth/01/question.mdx",
  check: { kind: "input" },
  why: "continuing",
  successes: 1,
  answers: 1,
  passes: 3,
};

const topics: TopicCard[] = [
  {
    id: "fifth",
    title: "The fifth",
    status: "learning",
    dueInDays: 2,
    recall: 0.8,
    successes: 1,
    answers: 1,
    group: "",
    requires: [],
    learnedAt: null,
    recent: [],
  },
  {
    id: "octave",
    title: "The octave",
    status: "due",
    dueInDays: 0,
    recall: 0.89,
    successes: 3,
    answers: 3,
    group: "",
    requires: [],
    learnedAt: 0,
    recent: [],
  },
];

function answered(over: Partial<CourseStep>, outcome: Partial<Outcome>): AskCard {
  const [card] = cardsFor({ ...step, showLesson: false, ...over });
  if (card.kind !== "ask") throw new Error("expected a question");
  const full: Outcome = { logged: true, score: 1, passed: true, correct: true, answer: null, ...outcome };
  return { ...card, phase: "result", outcome: full, settled: true };
}

test("a new topic gets its lesson before its question", () => {
  expect(cardsFor(step).map((card) => card.kind)).toEqual(["lesson", "ask"]);
  expect(cardsFor({ ...step, showLesson: false }).map((card) => card.kind)).toEqual(["ask"]);
  expect(cardsFor({ ...step, hasLesson: false }).map((card) => card.kind)).toEqual(["ask"]);
  expect(cardsFor(null).map((card) => card.kind)).toEqual(["empty"]);
});

test("a verdict is right or wrong when the app can tell, and the score when it cannot", () => {
  const outcome: Outcome = { logged: true, score: 1, passed: true, correct: true, answer: null };
  expect(verdict(outcome).word).toBe("Correct");
  expect(verdict({ ...outcome, score: 0, passed: false, correct: false }).word).toBe("Missed");
  expect(verdict({ ...outcome, score: 1, passed: true, correct: null }).word).toBe("Got it");
  expect(verdict({ ...outcome, score: 0.7, passed: true, correct: null })).toEqual({
    word: "Passed, 70%",
    tone: "met",
  });
  expect(verdict({ ...outcome, score: 0.5, passed: false, correct: null })).toEqual({
    word: "50%, not enough to pass",
    tone: "part",
  });
});

test("a success adds one and a miss takes one back", () => {
  expect(progressOf(answered({}, {}))).toBe(2);
  expect(progressOf(answered({}, { score: 0, passed: false, correct: false }))).toBe(0);
  expect(progressOf(answered({ successes: 3 }, {}))).toBe(3);
  expect(progressOf(answered({}, { logged: false }))).toBe(1);
});

test("the note says what the answer did to the schedule", () => {
  expect(scheduleNote(answered({}, {}), topics)).toBe("One more correct answer and this is learned.");
  expect(scheduleNote(answered({ successes: 0 }, {}), topics)).toBe("2 more correct answers to learn this.");
  expect(scheduleNote(answered({ successes: 2 }, {}), topics)).toBe("Learned. Back for review in about 2 days.");
  expect(scheduleNote(answered({}, { score: 0, passed: false, correct: false }), topics)).toBe(
    "A miss takes back one correct answer.",
  );
  expect(scheduleNote(answered({ kind: "review" }, {}), topics)).toBe("Next review in about 2 days.");
  expect(scheduleNote(answered({}, { logged: false }), topics)).toBe("");
});
