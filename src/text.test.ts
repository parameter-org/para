import { expect, test } from "vitest";
import { choiceForKey, dueIn } from "./text";

test("a wait is said roughly", () => {
  expect(dueIn(0.01)).toBe("within the hour");
  expect(dueIn(0.25)).toBe("in about 6 hours");
  expect(dueIn(1)).toBe("in about a day");
  expect(dueIn(4)).toBe("in about 4 days");
  expect(dueIn(21)).toBe("in about 3 weeks");
  expect(dueIn(90)).toBe("in about 3 months");
});

test("a digit picks an option by its place", () => {
  expect(choiceForKey("2", 3)).toBe(1);
  expect(choiceForKey("4", 3)).toBeNull();
  expect(choiceForKey("0", 3)).toBeNull();
  expect(choiceForKey("g", 3)).toBeNull();
  expect(choiceForKey("Enter", 2)).toBeNull();
});
