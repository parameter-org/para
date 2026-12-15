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

/** Start a session with the sidebar's Play; a session already on screen is left as it is. */
async function startSession(): Promise<void> {
  const start = await until(
    () => document.querySelector<HTMLButtonElement>("[data-study]") ?? current(".paper p, .prompt p"),
    "the course's Play or the first card",
  );
  if (start instanceof HTMLButtonElement) start.click();
}

/** Press a key the way a person does: cancelable, so a handler can take it. */
const key = (init: KeyboardEventInit) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));

/** Set a field's value the way typing does, so React reads it. */
function type(field: HTMLInputElement, text: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, text);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/** The course page: its topics, a topic's detail, priority, practice, a milestone, the views, and the palette. */
async function places(lines: string[]): Promise<void> {
  // Escape leaves the session for the course page.
  key({ key: "Escape" });
  const play = await until(
    () => document.querySelector<HTMLButtonElement>("[data-study]"),
    "the course page, after Escape",
  );
  // The page is on screen: Play is inside the window, not pushed out of it.
  const box = play.getBoundingClientRect();
  if (box.top < 0 || box.bottom > window.innerHeight || box.width === 0) {
    throw new Error(`Play is not on screen: ${JSON.stringify(box)} in a window ${window.innerHeight} tall`);
  }
  const courses = document.querySelectorAll(".sidebar [data-course]");
  lines.push(
    `course page: "${document.querySelector("[data-summary]")?.textContent}", ${courses.length} in the sidebar`,
  );
  const rows = await until(() => {
    const found = document.querySelectorAll<HTMLElement>(".topic-row");
    return found.length ? found : null;
  }, "the topics");
  lines.push(`topics: ${rows.length}, in ${document.querySelectorAll(".topic-group").length} groups`);

  // A topic opens its detail, where it is given priority 1, which its row then shows.
  const first = rows[0];
  const topicId = first.dataset.topic ?? "";
  first.querySelector<HTMLButtonElement>(".topic-main")?.click();
  await until(() => document.querySelector(".detail"), "the topic's detail");
  // A menu's choice, by the name it shows.
  const choose = async (scope: string, name: string) => {
    (
      await until(() => document.querySelector<HTMLButtonElement>(`${scope} .select-button`), `the menu in ${scope}`)
    ).click();
    (
      await until(
        () =>
          [...document.querySelectorAll<HTMLButtonElement>(`${scope} .select-menu button`)].find((b) =>
            b.textContent?.trim().endsWith(name),
          ),
        `${name} in the menu`,
      )
    ).click();
  };
  const shows = (scope: string) =>
    document.querySelector(`${scope} .select-button`)?.getAttribute("aria-label")?.split(": ").pop();
  await choose(".detail-field", "Urgent");
  await until(() => document.querySelector(`[data-topic="${CSS.escape(topicId)}"] .prio-1`), "priority 1 on the row");
  lines.push(`priority: ${topicId} is priority 1`);
  await choose(".detail-field", "No priority");
  await until(() => document.querySelector(`[data-topic="${CSS.escape(topicId)}"] .prio-4`), "priority 4 again");

  // Known: the topic is to be checked, not taught, and says so; then back.
  const fromMore = async (name: string) => {
    document.querySelector<HTMLButtonElement>(".detail-head .menu > button")?.click();
    (
      await until(
        () =>
          [...document.querySelectorAll<HTMLButtonElement>(".detail-head .popover button")].find((b) =>
            b.textContent?.startsWith(name),
          ),
        `${name} in the detail's menu`,
      )
    ).click();
  };
  await fromMore("I already know this");
  await until(
    () => document.querySelector(`[data-topic="${CSS.escape(topicId)}"] .chip.known`),
    "the topic marked known",
  );
  lines.push("known: a topic marked to be checked without its lesson");
  await fromMore("Teach it after all");
  await until(
    () => !document.querySelector(`[data-topic="${CSS.escape(topicId)}"] .chip.known`),
    "the topic taught again",
  );

  // The course's own settings: priority 2 is kept, and its form shows it again.
  document.querySelector<HTMLButtonElement>(".toolbar .menu > button")?.click();
  (
    await until(
      () =>
        [...document.querySelectorAll<HTMLButtonElement>(".popover button")].find(
          (b) => b.textContent === "Course settings…",
        ),
      "Course settings in the menu",
    )
  ).click();
  await until(() => document.querySelector(".course-settings"), "the course settings");
  await choose(".course-settings", "High");
  await until(() => shows(".course-settings") === "High", "High chosen");
  document.querySelector<HTMLButtonElement>(".course-settings button[type=submit]")?.click();
  await until(() => !document.querySelector(".course-settings"), "the course settings saved");
  document.querySelector<HTMLButtonElement>(".toolbar .menu > button")?.click();
  (
    await until(
      () =>
        [...document.querySelectorAll<HTMLButtonElement>(".popover button")].find(
          (b) => b.textContent === "Course settings…",
        ),
      "Course settings again",
    )
  ).click();
  await until(() => document.querySelector(".course-settings"), "the form again");
  await wait(300);
  if (shows(".course-settings") !== "High") {
    throw new Error(`priority 2 was not kept: the form shows ${shows(".course-settings")}`);
  }
  await choose(".course-settings", "No priority");
  document.querySelector<HTMLButtonElement>(".course-settings button[type=submit]")?.click();
  await until(() => !document.querySelector(".course-settings"), "the course settings put back");
  lines.push("course settings: priority 2 kept, then put back");

  // Two topics picked, as Cmd-click picks them, make a milestone from the bar; it opens on its
  // own page with them and what they need, and shows under its course in the sidebar.
  const rowsNow = [...document.querySelectorAll<HTMLElement>(".topic-list [data-topic] .topic-main")].slice(0, 2);
  for (const one of rowsNow) one.dispatchEvent(new MouseEvent("click", { bubbles: true, metaKey: true }));
  await until(() => document.querySelector(".picked-bar"), "the picked bar");
  lines.push(`picked: ${document.querySelector(".picked-count")?.textContent}`);
  (
    await until(() => document.querySelector<HTMLButtonElement>(".picked-bar .select-button"), "Add to milestone")
  ).click();
  (
    await until(
      () =>
        [...document.querySelectorAll<HTMLButtonElement>(".picked-bar .select-menu button")].find((b) =>
          b.textContent?.includes("New milestone"),
        ),
      "New milestone in the bar",
    )
  ).click();
  const title = await until(
    () => document.querySelector<HTMLInputElement>(".milestone-form .form-title"),
    "the milestone form",
  );
  type(title, "Smoke");
  await wait(50);
  document.querySelector<HTMLButtonElement>(".milestone-form button[type=submit]")?.click();
  await until(() => document.querySelector(".milestone-page"), "the milestone's page");
  const held = await until(() => {
    const found = document.querySelectorAll(".topic-list [data-topic]");
    return found.length ? found : null;
  }, "the milestone's topics");
  await until(() => document.querySelector('[data-side-milestone="Smoke"]'), "the milestone in the sidebar");
  lines.push(`milestone: Smoke, with ${held.length} topic${held.length === 1 ? "" : "s"}, under its course`);
  [...document.querySelectorAll<HTMLButtonElement>(".milestone-actions button")]
    .find((b) => b.textContent === "Edit")
    ?.click();
  (
    await until(
      () =>
        [...document.querySelectorAll<HTMLButtonElement>(".milestone-form button")].find(
          (b) => b.textContent === "Delete",
        ),
      "Delete in the form",
    )
  ).click();
  await until(
    () => !document.querySelector(".milestone-page") && !document.querySelector("[data-milestone]"),
    "the milestone deleted",
  );

  // A locked topic dragged to the top of Up next stays there.
  const upRows = () => [...document.querySelectorAll<HTMLElement>('[data-sortable="next"] [data-row]')];
  const last = upRows().at(-1);
  if (last && upRows().length > 1) {
    const lastId = last.dataset.row ?? "";
    const top = upRows()[0].getBoundingClientRect();
    const from = last.getBoundingClientRect();
    const fire = (x: number, y: number, kind: string, target: EventTarget) =>
      target.dispatchEvent(new PointerEvent(kind, { bubbles: true, clientX: x, clientY: y, button: 0 }));
    fire(from.left + 40, from.top + 10, "pointerdown", last.querySelector(".topic-main") as HTMLElement);
    for (let step = 1; step <= 5; step++) {
      fire(from.left + 40, from.top + 10 + ((top.top + 4 - from.top - 10) * step) / 5, "pointermove", window);
      await wait(20);
    }
    fire(from.left + 40, top.top + 4, "pointerup", window);
    await until(() => upRows()[0]?.dataset.row === lastId, "the dragged topic first in Up next");
    lines.push(`reordered: ${lastId} to the top of Up next`);
  }

  // Each view draws.
  const tab = (name: string) =>
    [...document.querySelectorAll<HTMLButtonElement>(".tabs button")].find((b) => b.textContent === name)?.click();
  await until(() => document.querySelector(".progress-view .figures"), "the progress, on the course page");
  tab("Map");
  const nodes = await until(() => {
    const found = document.querySelectorAll(".map .node");
    return found.length ? found : null;
  }, "the map");
  lines.push(`views: progress on the page, and a map of ${nodes.length} topics`);
  tab("List");

  // Grouped by priority, a row dragged into Urgent becomes priority 1, then back.
  const groupBy = async (value: string) => {
    const name = value.charAt(0).toUpperCase() + value.slice(1);
    (await until(() => document.querySelector<HTMLButtonElement>(".group-by .select-button"), "Group by")).click();
    (
      await until(
        () =>
          [...document.querySelectorAll<HTMLButtonElement>(".select-menu button")].find((b) =>
            b.textContent?.trim().endsWith(name),
          ),
        `${name} in Group by`,
      )
    ).click();
  };
  const dragTo = async (row: HTMLElement, group: string) => {
    const from = row.getBoundingClientRect();
    const to = document.querySelector(`[data-sortable="${group}"]`)?.getBoundingClientRect();
    if (!to) throw new Error(`there is no group ${group} to drop in`);
    const at = (x: number, y: number, type: string, target: EventTarget) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }));
    const main = row.querySelector(".topic-main") as HTMLElement;
    at(from.left + 40, from.top + 10, "pointerdown", main);
    for (let step = 1; step <= 5; step++) {
      at(from.left + 40, from.top + 10 + ((to.top + to.height - 12 - from.top - 10) * step) / 5, "pointermove", window);
      await wait(20);
    }
    at(from.left + 40, to.top + to.height - 12, "pointerup", window);
  };
  await groupBy("priority");
  const dragged = await until(
    () => document.querySelector<HTMLElement>('[data-sortable="4"] [data-row]'),
    "a topic of no priority",
  );
  const draggedId = dragged.dataset.topic ?? "";
  await dragTo(dragged, "1");
  await until(
    () => document.querySelector(`[data-sortable="1"] [data-row="${CSS.escape(draggedId)}"]`),
    "the topic dragged into Urgent",
  );
  lines.push(`dragged: ${draggedId} into Urgent`);
  await dragTo(document.querySelector(`[data-row="${CSS.escape(draggedId)}"]`) as HTMLElement, "4");
  await until(
    () => document.querySelector(`[data-sortable="4"] [data-row="${CSS.escape(draggedId)}"]`),
    "the topic dragged back",
  );
  await groupBy("section");
  await until(() => document.querySelector(".topic-list [data-topic]"), "the list by section");
  await groupBy("status");
  await until(() => document.querySelector('[data-sortable="next"]'), "the list by status");

  // Practise from the detail starts a session of that topic alone.
  document.querySelector<HTMLButtonElement>(".detail-actions .btn.primary")?.click();
  await until(() => document.querySelector(".session-bar") && current(".prompt, .paper"), "a session of one topic");
  lines.push("practised one topic from its detail");
  key({ key: "Escape" });
  await until(() => document.querySelector("[data-study]"), "the course page again");

  // Settings: Dark darkens the window, and System gives it back to the device.
  document.querySelector<HTMLButtonElement>("[data-settings]")?.click();
  (
    await until(() => document.querySelector<HTMLButtonElement>('[data-theme-choice="dark"]'), "the theme choice")
  ).click();
  const shade = () => getComputedStyle(document.querySelector(".window") as Element).backgroundColor;
  await until(() => document.documentElement.dataset.theme === "dark", "the dark theme set");
  const dark = shade();
  document.querySelector<HTMLButtonElement>('[data-theme-choice="system"]')?.click();
  await until(() => !document.documentElement.dataset.theme, "the theme back to the device's");
  lines.push(`settings: dark is ${dark}, system is ${shade()}`);
  if (dark === shade() && !matchMedia("(prefers-color-scheme: dark)").matches) {
    throw new Error(`the dark theme did not darken the window: ${dark}`);
  }
  document.querySelector<HTMLButtonElement>(".sidebar [data-course]")?.click();
  await until(() => document.querySelector("[data-study]"), "back to the course");

  // Search opens with its key, finds a command of the page, with its key, and a topic, which it opens.
  key({ key: "k", metaKey: true });
  const field = await until(() => document.querySelector<HTMLInputElement>(".palette-field"), "search");
  type(field, "milestone");
  const found = await until(() => document.querySelector(".palette-group button.on"), "a command found");
  lines.push(
    `search: "milestone" finds ${found.querySelector(".palette-label")?.textContent} (${found.querySelector("kbd")?.textContent})`,
  );
  const someTopic = document.querySelector<HTMLElement>(".topic-list [data-topic]")?.dataset.topic ?? "";
  const someTitle = document.querySelector(`[data-topic="${CSS.escape(someTopic)}"] .topic-title`)?.textContent ?? "";
  type(field, someTitle);
  await until(
    () =>
      [...document.querySelectorAll(".palette-group")].some(
        (group) => group.querySelector("h3")?.textContent === "Topics",
      ),
    "the topic in search",
  );
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  await until(() => !document.querySelector(".palette-field"), "search closed");
  await until(() => document.querySelector(".detail h2")?.textContent === someTitle, "the topic found, opened");
  lines.push(`search: "${someTitle}" opens its detail`);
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
      () => document.querySelector<HTMLElement>("[data-add]") ?? current(".paper p, .prompt p"),
      "the sidebar or the first card",
    );
    if (first.matches("[data-add]") && !document.querySelector(".sidebar [data-course]")) {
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
    if (first.matches("[data-add]")) {
      lines.push(`course page: ${document.querySelector("[data-summary]")?.textContent}`);
      document.querySelector<HTMLButtonElement>("[data-study]")?.click();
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
