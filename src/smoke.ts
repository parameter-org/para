// The app checking itself. Started with PARA_SMOKE set, the app starts with no course,
// chooses the Intervals example, goes through whatever the scheduler gives it first,
// reports what it saw to the process, and exits. It is the one check that runs the real
// window: the chooser, the build, the course scheme, and the session together.

import { explain, smokeEnabled, smokeReport } from "./api";
import { courseUrl } from "./course";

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
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

export async function smoke(): Promise<void> {
  if (!(await smokeEnabled())) return;
  const lines: string[] = [];
  try {
    const first = await until(
      () => current(".paper p, .prompt p") ?? document.querySelector<HTMLElement>(".courses button"),
      "the chooser or the first card",
    );
    if (first instanceof HTMLButtonElement) {
      // Choosing a course opens it and reloads the page. The check starts again there.
      const intervals = [...document.querySelectorAll<HTMLButtonElement>(".courses button")].find((button) =>
        button.textContent?.includes("Intervals"),
      );
      if (!intervals) throw new Error("the chooser does not list the Intervals example");
      sessionStorage.setItem("parameter-smoke", "chose Intervals from the chooser");
      intervals.click();
      return;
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
    const choice = current(".choices button");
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
    let previous: Element | null = prompt.closest(".card");
    for (let turn = 0; turn < 6 && !viaComponent; turn++) {
      // The question that is current now, and not the one just answered.
      // A body loads on demand, so wait until the question can be answered.
      const asked = await until(() => {
        const found = current("div.prompt");
        const card = found?.closest(".card");
        if (!found || card === previous) return null;
        const answerable = card?.querySelector(".name-it button, .choices button, input.field");
        return answerable ? found : null;
      }, "the next question");
      previous = asked.closest(".card");
      const picker = asked.querySelector<HTMLButtonElement>(".name-it button");
      const option = current(".choices button");
      const typed = current("input.field");
      if (picker) {
        picker.click();
        viaComponent = true;
        lines.push(`answered through a component: ${picker.textContent?.trim()}`);
      } else if (option) {
        option.click();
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
      const count = document.querySelectorAll(".card").length;
      press("Enter");
      await until(() => document.querySelectorAll(".card").length > count, "the card after it");
    }
    if (!viaComponent) throw new Error("no question with a component came up");
    // A component's stylesheet is on the page once the component is loaded.
    await import(/* @vite-ignore */ courseUrl("src/components/NameIt.tsx"));
    const sheet = document.querySelector<HTMLStyleElement>('style[data-course="src/components/NameIt.css"]');
    if (!sheet?.textContent?.includes(".name-it")) throw new Error("the stylesheet of NameIt is not on the page");
    lines.push("a course stylesheet is on the page");

    // A link to a file must not move the window away from the app.
    const link = document.createElement("a");
    link.href = "elsewhere.html";
    document.body.append(link);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    link.remove();
    if (!click.defaultPrevented) throw new Error("a link to a file was left to move the window");
    lines.push("a link to a file stays in the app");

    await smokeReport(true, lines.join("\n"));
  } catch (reason) {
    lines.push(`failed: ${explain(reason)}`);
    await smokeReport(false, lines.join("\n"));
  }
}
