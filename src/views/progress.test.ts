import { describe, expect, it } from "vitest";
import type { MilestoneView, TopicCard } from "../types";
import { endOfDay, layers, milestoneProgress, project } from "./progress";

const DAY = 86_400;
const NOW = endOfDay("2027-01-01") - 12 * 3600;

function topic(id: string, learnedDaysAgo: number | null, requires: string[] = []): TopicCard {
  return {
    id,
    title: id,
    status: learnedDaysAgo == null ? "new" : "retained",
    dueInDays: null,
    recall: null,
    successes: learnedDaysAgo == null ? 0 : 3,
    answers: learnedDaysAgo == null ? 0 : 3,
    group: "",
    requires,
    learnedAt: learnedDaysAgo == null ? null : NOW - learnedDaysAgo * DAY,
    recent: [],
  };
}

describe("project", () => {
  it("carries the last two weeks' pace forward", () => {
    // Seven topics in two weeks: half a topic a day, so four more take eight days.
    const topics = [1, 2, 4, 6, 8, 10, 12].map((ago, index) => topic(`t${index}`, ago));
    const projection = project(topics, 4, NOW, null);
    expect(projection.at).toBeCloseTo(NOW + 8 * DAY, -1);
    expect(projection.early).not.toBeNull();
  });

  it("uses the new topics a day the learner set when there is no pace yet, and nothing otherwise", () => {
    expect(project([topic("a", null)], 4, NOW, 2).at).toBeCloseTo(NOW + 2 * DAY, -1);
    expect(project([topic("a", null)], 4, NOW, null).at).toBeNull();
  });

  it("is done when nothing remains", () => {
    expect(project([], 0, NOW, null).done).toBe(true);
  });
});

describe("milestoneProgress", () => {
  const milestone = (by: string): MilestoneView => ({
    title: "Midterm",
    topics: ["*"],
    holds: ["a", "b", "c", "d"],
    recallOnDate: {},
    by,
    target: "learned",
  });
  // Two learned in the last fortnight: a topic a week.
  const topics = [topic("a", 2), topic("b", 9), topic("c", null), topic("d", null)];

  it("is on track when the projection lands well before the date", () => {
    const progress = milestoneProgress(milestone("2027-03-01"), topics, NOW, null);
    expect(progress.learned).toBe(2);
    expect(progress.standing).toBe("on-track");
  });

  it("is off track when it lands after, and says the pace it needs", () => {
    const progress = milestoneProgress(milestone("2027-01-04"), topics, NOW, null);
    expect(progress.standing).toBe("off-track");
    expect(progress.needsPerWeek).toBeGreaterThan(2);
  });
});

describe("layers", () => {
  it("puts a topic one past the deepest thing it needs", () => {
    const depth = layers([topic("a", null), topic("b", null, ["a"]), topic("c", null, ["a", "b"])]);
    expect([depth.get("a"), depth.get("b"), depth.get("c")]).toEqual([0, 1, 2]);
  });
});

describe("withNeeds", async () => {
  const { withNeeds } = await import("./Course");
  it("moves what a topic needs to just before it, and leaves the rest in order", () => {
    const byId = new Map([topic("a", null), topic("b", null, ["a"]), topic("c", null)].map((one) => [one.id, one]));
    expect(withNeeds(["b", "c", "a"], byId)).toEqual(["a", "b", "c"]);
    expect(withNeeds(["c", "a", "b"], byId)).toEqual(["c", "a", "b"]);
  });
});

describe("a Ready milestone", () => {
  it("is done only once every topic would be recalled well enough on the day", () => {
    const learnedAll = [topic("a", 2), topic("b", 3)];
    const ready = (recallOnDate: Record<string, number>): MilestoneView => ({
      title: "Exam",
      topics: ["*"],
      holds: ["a", "b"],
      recallOnDate,
      by: "2027-02-01",
      target: "ready",
      recall: 0.95,
    });
    expect(milestoneProgress(ready({ a: 0.97, b: 0.96 }), learnedAll, NOW, null).standing).toBe("done");
    const short = milestoneProgress(ready({ a: 0.97, b: 0.8 }), learnedAll, NOW, null);
    expect(short.standing).toBe("on-track");
    expect(short.ready).toBe(1);
  });
});
