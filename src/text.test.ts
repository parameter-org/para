import { expect, test } from "vitest";
import { choiceForKey, dueIn, judgmentForKey } from "./text";

test("a wait is said roughly", () => {
  expect(dueIn(0.01)).toBe("within the hour");
  expect(dueIn(0.25)).toBe("in about 6 hours");
  expect(dueIn(1)).toBe("in about a day");
  expect(dueIn(4)).toBe("in about 4 days");
  expect(dueIn(21)).toBe("in about 3 weeks");
  expect(dueIn(90)).toBe("in about 3 months");
});

test("a digit from one to three is a judgment of one's own answer", () => {
  expect(judgmentForKey("1")).toBe(0);
  expect(judgmentForKey("2")).toBe(0.5);
  expect(judgmentForKey("3")).toBe(1);
  expect(judgmentForKey("4")).toBeNull();
  expect(judgmentForKey("a")).toBeNull();
});

test("a digit picks a choice by its place, and a letter by its text", () => {
  expect(choiceForKey("2", ["F", "G", "B"])).toBe("G");
  expect(choiceForKey("g", ["F", "G", "B"])).toBe("G");
  expect(choiceForKey("4", ["F", "G", "B"])).toBeNull();
  // The printed number wins over a choice whose text is that digit.
  expect(choiceForKey("1", ["2", "1"])).toBe("2");
  expect(choiceForKey("Enter", ["F", "G"])).toBeNull();
});
