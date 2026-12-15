// The app checking itself. Started with PARA_SMOKE set, the app starts with no course,
// chooses the Intervals example, goes through whatever the scheduler gives it first, then
// opens Parameter's player conformance course and renders each of its lessons, reports
// what it saw to the process, and exits. It is the one check that runs the real window:
// the chooser, the build, the course scheme, the session, and the `parameter` module together.

import * as React from "react";
import { createRoot } from "react-dom/client";
import { explain, libraryAdd, librarySnapshots, smokeConformanceCourse, smokeEnabled, smokeReport } from "./api";
import { CourseContent } from "./content";
import { courseUrl } from "./course";

// The lessons of the conformance course. Each checks part of the player specification as it is shown,
// and marks every check `data-conformance="pass"`, `"fail"`, or `"waiting"`.
const CONFORMANCE_LESSONS = ["src/01-the-module/topic.mdx", "src/02-files/topic.mdx", "src/03-styling/topic.mdx"];
const STAGE = "parameter-smoke-stage";
const CONFORMANCE_ID = "parameter-smoke-conformance";

/** Render each lesson of the conformance course off screen, and say what its checks found. */
async function conformance(lines: string[]): Promise<void> {
  const course = sessionStorage.getItem(CONFORMANCE_ID) ?? "";
  // The library is open once a first card is on screen.
  await startSession();
  await until(() => current(".paper p, .prompt p"), "the conformance course's first card");
  const host = document.createElement("div");
  host.style.cssText = "position: absolute; left: -10000px; top: 0; width: 600px";
  document.body.append(host);
  const root = createRoot(host);
  // Each lesson in a box of its own, so the check waits until every lesson has loaded.
  root.render(
    React.createElement(
      React.Fragment,
      null,
      CONFORMANCE_LESSONS.map((path) =>
        React.createElement(
          "section",
          { key: path, "data-lesson": path },
          React.createElement(CourseContent, { course, path }),
        ),
      ),
    ),
  );
  const checks = () => [...host.querySelectorAll<HTMLElement>("[data-conformance]")];
  await until(() => {
    const lessons = [...host.querySelectorAll("[data-lesson]")];
    const loaded =
      lessons.length === CONFORMANCE_LESSONS.length &&
      lessons.every((lesson) => lesson.querySelector("[data-conformance], .error"));
    return loaded && !checks().some((check) => check.dataset.conformance === "waiting");
  }, "every conformance check");
  const total = checks().length;
  const failed = checks()
    .filter((check) => check.dataset.conformance !== "pass")
    .map((check) => check.textContent);
  const shown = host.querySelector(".error");
  root.unmount();
  host.remove();
  if (shown) throw new Error(`a conformance lesson could not be shown: ${shown.textContent}`);
  if (failed.length > 0) {
    throw new Error(`the player conformance checks failed: ${failed.join("; ")}`);
  }
  lines.push(`player conformance: all ${total} checks in the lessons passed`);
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function until<T>(read: () => T | null | undefined | false, label: string): Promise<T> {
  for (let tries = 0; tries < 200; tries += 1) {
    const found = read();
    if (found) return found;
    await wait(50);
  }
  throw new Error(`timed out waiting for ${label}`);
}

const current = (selector: string) => document.querySelector<HTMLElement>(`.card:not([inert]) ${selector}`);

/** From Today, start a session; a session already on screen is left as it is. */
async function startSession(): Promise<void> {
  const start = await until(
    () => document.querySelector<HTMLButtonElement>("[data-start]") ?? current(".paper p, .prompt p"),
    "Today or the first card",
  );
  if (start instanceof HTMLButtonElement) start.click();
}

/** Press a key the way a person does: cancelable, so a handler can take it. */
const key = (init: KeyboardEventInit) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));

/** Home and what opens from it: a course's topics, practice of one topic, the plan, the stats, and the palette. */
async function places(lines: string[]): Promise<void> {
  // Escape leaves the session for Home.
  key({ key: "Escape" });
  await until(() => document.querySelector(".home [data-start]"), "Home, after Escape");
  // Home is on screen: Start is inside the window, not pushed out of it.
  const start = document.querySelector(".home [data-start]")?.getBoundingClientRect();
  if (!start || start.top < 0 || start.bottom > window.innerHeight || start.width === 0) {
    throw new Error(`Start is not on screen: ${JSON.stringify(start)} in a window ${window.innerHeight} tall`);
  }
  const tiles = document.querySelectorAll<HTMLButtonElement>(".home-courses .tile[data-course]");
  lines.push(
    `home: "${document.querySelector(".home-sentence")?.textContent}", ${tiles.length} ${tiles.length === 1 ? "course" : "courses"}`,
  );
  // A course's tile opens its outline; a topic's menu practises it, as a plan the session studies by.
  tiles[0].click();
  const rows = await until(() => {
    const found = document.querySelectorAll(".sheet .outline-row");
    return found.length ? found : null;
  }, "the course's outline");
  lines.push(`course sheet: ${rows.length} topics`);
  const menu = await until(
    () => document.querySelector<HTMLButtonElement>(".sheet .outline-row .menu-button"),
    "a topic's menu",
  );
  menu.click();
  const practise = await until(
    () =>
      [...document.querySelectorAll<HTMLButtonElement>(".menu-list button")].find((b) => b.textContent === "Practise"),
    "Practise in the menu",
  );
  practise.click();
  await until(
    () => document.querySelector(".session-bar") && current(".prompt, .paper"),
    "a session by the practice plan",
  );
  key({ key: "Escape" });
  const select = await until(() => document.querySelector<HTMLSelectElement>(".home-plan select"), "the plan's choice");
  await until(() => select.value.startsWith("topic/"), "the practice plan chosen");
  lines.push(`practised one topic: ${select.selectedOptions[0]?.textContent}`);
  // Back to every course with the plan's choice.
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(select, "");
  select.dispatchEvent(new Event("change", { bubbles: true }));
  await until(
    () => document.querySelector<HTMLSelectElement>(".home-plan select")?.value === "",
    "every course chosen",
  );
  // The stats open over Home, and Escape closes them.
  [...document.querySelectorAll<HTMLButtonElement>(".home-foot button")]
    .find((b) => b.textContent === "Stats")
    ?.click();
  const stat = await until(() => {
    const found = document.querySelectorAll(".sheet .tile");
    return found.length ? found : null;
  }, "the stats");
  const answered = [...stat].find((tile) => tile.querySelector(".tile-label")?.textContent?.startsWith("answers,"));
  lines.push(`stats: ${stat.length} tiles, ${answered?.querySelector(".tile-value")?.textContent} answers`);
  key({ key: "Escape" });
  await until(() => !document.querySelector(".sheet"), "the stats closed");
  // The palette opens with its key, finds a command, and closes.
  key({ key: "k", metaKey: true });
  const field = await until(() => document.querySelector<HTMLInputElement>(".palette-field"), "the palette");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, "stats");
  field.dispatchEvent(new Event("input", { bubbles: true }));
  const found = await until(() => document.querySelector(".palette-list button.on"), "a command found");
  lines.push(`palette: "stats" finds ${found.querySelector("span")?.textContent}`);
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  await until(() => !document.querySelector(".palette"), "the palette closed");
}
// Cancelable, as a real key press is, so that a handler can take it. Returns false when
// one did, with `preventDefault()`.
const press = (key: string) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

export async function smoke(): Promise<void> {
  if (!(await smokeEnabled())) return;
  const lines: string[] = JSON.parse(sessionStorage.getItem(STAGE) ?? "[]");
  try {
    if (lines.length > 0) {
      // The second stage, after the page reloaded with the conformance course open.
      sessionStorage.removeItem(STAGE);
      await conformance(lines);
      await smokeReport(true, lines.join("\n"));
      return;
    }
    const first = await until(
      () => document.querySelector<HTMLElement>("[data-start]") ?? current(".paper p, .prompt p"),
      "Home or the first card",
    );
    if (first.matches("[data-start]") && !document.querySelector(".home-courses .tile[data-course]")) {
      // Adding a course to the empty library reloads the page. The check starts again there.
      document.querySelector<HTMLButtonElement>("[data-add]")?.click();
      const intervals = await until(
        () =>
          [...document.querySelectorAll<HTMLButtonElement>(".add-buttons button")].find((button) =>
            button.textContent?.includes("Intervals"),
          ),
        "Intervals offered to add",
      );
      sessionStorage.setItem("parameter-smoke", "added Intervals to the empty library");
      intervals.click();
      return;
    }
    if (first.matches("[data-start]")) {
      lines.push(`home: ${document.querySelector(".home-sentence")?.textContent}`);
      first.click();
      await until(() => current(".paper p, .prompt p"), "the first card");
    }
    lines.push(sessionStorage.getItem("parameter-smoke") ?? "opened the course without the chooser");
    // How long after the page started each stage was done: the course opened, its MDX
    // compiled, the course built, the session ready, the first step fetched, and the first
    // lesson or prompt loaded.
    const marks = performance.getEntriesByType("mark").filter((mark) => mark.name.startsWith("parameter:"));
    const stages = new Map(marks.map((mark) => [mark.name.slice("parameter:".length), Math.round(mark.startTime)]));
    lines.push(`timing in ms: ${[...stages].map(([stage, at]) => `${stage} ${at}`).join(", ")}`);
    if (current("article.paper:not(.aside-lesson)") && !current("div.prompt")) {
      lines.push(`lesson: ${current(".paper p")?.textContent?.slice(0, 60)}`);
      // Enter moves from the lesson to its first question.
      press("Enter");
    }
    const prompt = await until(() => current("div.prompt p"), "the first question");
    lines.push(`question: ${prompt.textContent?.slice(0, 60)}`);
    const shown = document.querySelector(".card:not([inert]) .error");
    if (shown) throw new Error(`an error is on screen: ${shown.textContent}`);

    const field = current("input.field");
    const choice = current(".choices .option");
    if (field instanceof HTMLInputElement) {
      // React reads the value through its own setter, so set it the way typing would.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, "not the answer");
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await wait(50);
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      lines.push("answered: typed a wrong answer");
    } else if (choice) {
      choice.click();
      lines.push(`answered: picked ${choice.textContent}`);
    } else {
      throw new Error("the first question has no answer field and no choices");
    }
    const verdict = await until(() => current(".verdict"), "the verdict");
    lines.push(`verdict: ${verdict.textContent}`);
    // A wrong answer is followed by the right one.
    const shownAnswer = field ? current(".keyed .answer") : current(".choices.settled .option.right");
    if (!shownAnswer) throw new Error("the right answer is not shown after a wrong one");
    lines.push(`then the answer: ${shownAnswer.textContent?.replace(/\s+/g, " ").trim()}`);
    const note = await until(() => current(".schedule"), "the schedule note");
    lines.push(`note: ${note.textContent}`);
    // Enter moves on to the next card.
    const before = document.querySelectorAll(".card").length;
    press("Enter");
    await until(() => document.querySelectorAll(".card").length > before, "the next card");
    lines.push(`cards after moving on: ${document.querySelectorAll(".card").length}`);

    // Answer until a question with a component comes up, and answer it through the
    // component: its result goes through submit({ score, response }) to the log.
    let viaComponent = false;
    let viaChoice = false;
    let previous: Element | null = prompt.closest(".card");
    for (let turn = 0; turn < 6 && !viaComponent; turn++) {
      // The question that is current now, and not the one just answered.
      // A body loads on demand, so wait until the question can be answered.
      const asked = await until(() => {
        const found = current("div.prompt");
        const card = found?.closest(".card");
        if (!found || card === previous) return null;
        const answerable = card?.querySelector(".name-it button, .choices .option, input.field");
        return answerable ? found : null;
      }, "the next question");
      previous = asked.closest(".card");
      const picker = asked.querySelector<HTMLButtonElement>(".name-it button");
      const option = current(".choices .option");
      const typed = current("input.field");
      if (picker) {
        // The component's useKeys handler takes the digit with preventDefault().
        // The buttons are drawn a moment before the component's effect subscribes, so
        // press until a key is taken, as a person would.
        await until(() => (press("1") ? null : true), "the component's key handler to take the key 1");
        viaComponent = true;
        lines.push(`answered through a component's key: ${picker.textContent?.trim()}`);
      } else if (option) {
        // A control inside an option works without picking it.
        const inner = option.querySelector<HTMLButtonElement>(".body button");
        if (inner) {
          inner.click();
          await wait(150);
          if (current(".verdict") || option.querySelector<HTMLInputElement>(".pick")?.checked) {
            throw new Error("pressing a button inside an option picked the option");
          }
          lines.push("a button inside an option worked without picking it");
        }
        option.click();
        viaChoice = true;
        const options = current(".choices")?.querySelectorAll(".option").length ?? 0;
        lines.push(`answered a choice of ${options} options: picked ${option.textContent?.replace(/^\d/, "").trim()}`);
      } else if (typed instanceof HTMLInputElement) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(typed, "880");
        typed.dispatchEvent(new Event("input", { bubbles: true }));
        await wait(50);
        typed.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      } else {
        const card = asked.closest(".card");
        throw new Error(
          `a question with no way to answer it: ${card?.className} ${card?.outerHTML.replace(/\s+/g, " ").slice(0, 600)}`,
        );
      }
      const said = await until(() => current(".verdict"), "a verdict");
      if (viaComponent) lines.push(`verdict: ${said.textContent}`);
      if (option && !current(".choices.settled .option.right"))
        throw new Error("a choice does not mark its right option");
      const count = document.querySelectorAll(".card").length;
      press("Enter");
      await until(() => document.querySelectorAll(".card").length > count, "the card after it");
    }
    if (!viaComponent) throw new Error("no question with a component came up");
    if (!viaChoice) throw new Error("no question with a choice came up");
    // A component's stylesheet is on the page once the component is loaded.
    const intervals = (await librarySnapshots()).find((one) => one.title === "Intervals");
    if (!intervals) throw new Error("Intervals is not in the library");
    await import(/* @vite-ignore */ courseUrl(intervals.id, "src/components/NameIt.tsx"));
    const sheet = document.querySelector<HTMLStyleElement>('style[data-course="src/components/NameIt.css"]');
    if (!sheet?.textContent?.includes(".name-it")) throw new Error("the stylesheet of NameIt is not on the page");
    lines.push("a course stylesheet is on the page");

    await places(lines);

    // A link to a file must not move the window away from the app.
    const link = document.createElement("a");
    link.href = "elsewhere.html";
    document.body.append(link);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    link.remove();
    if (!click.defaultPrevented) throw new Error("a link to a file was left to move the window");
    lines.push("a link to a file stays in the app");

    // Then the conformance course. Opening a course reloads the page, and the check goes on
    // there with what it has seen so far.
    const course = await smokeConformanceCourse();
    if (!course) throw new Error("the player conformance course is missing: run `npm run sync`");
    const added = await libraryAdd(course);
    if (!added.open) {
      throw new Error(
        `the conformance course does not open: ${added.diagnostics.map((found) => found.message).join("; ")}`,
      );
    }
    lines.push("added the conformance course beside Intervals");
    sessionStorage.setItem(CONFORMANCE_ID, added.id);
    sessionStorage.setItem(STAGE, JSON.stringify(lines));
    window.location.reload();
  } catch (reason) {
    lines.push(`failed: ${explain(reason)}`);
    await smokeReport(false, lines.join("\n"));
  }
}
