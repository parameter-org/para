// Search, and every command, in one place, after Raycast and Linear: type to find a topic, a
// milestone, a course, or a command, in sections, each with its icon and, for a command, its
// key. With nothing typed it shows what can be done here. Arrows move, Enter opens or runs,
// Escape closes. Cmd or Ctrl with K opens it from anywhere, as does the sidebar's search.

import { useEffect, useMemo, useRef, useState } from "react";

export type Section = "Here" | "Topics" | "Milestones" | "Courses" | "Commands";
const ORDER: Section[] = ["Here", "Topics", "Milestones", "Courses", "Commands"];

export interface Command {
  id: string;
  label: string;
  /** A word or two beside the label: the course a topic is in, or what a command acts on. */
  hint: string;
  /** The key that does it without the palette, shown beside it so it is learned. */
  keys?: string;
  /** Where it is listed. Commands of the page in view are Here. */
  section?: Section;
  icon?: React.ReactNode;
  run: () => void;
}

/** How well `text` matches a command: the start of its label first, then a word in it, then
 *  anywhere. Zero is no match. */
function score(command: Command, words: string[]): number {
  if (!words.length) return 1;
  const label = command.label.toLowerCase();
  const all = `${label} ${command.hint.toLowerCase()}`;
  if (!words.every((word) => all.includes(word))) return 0;
  const first = words[0];
  if (label.startsWith(first)) return 3;
  if (label.split(/\s+/).some((word) => word.startsWith(first))) return 2;
  return 1;
}

export function Palette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => field.current?.focus(), []);

  // In sections, best matches first within each. With nothing typed: what can be done here,
  // and the courses, but not every topic.
  const groups = useMemo(() => {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = commands
      .map((command) => ({ command, score: score(command, words) }))
      .filter((one) => one.score > 0)
      .filter((one) => words.length || (one.command.section ?? "Commands") !== "Topics");
    return ORDER.map((section) => ({
      section,
      items: shown
        .filter((one) => (one.command.section ?? "Commands") === section)
        .sort((left, right) => right.score - left.score)
        .slice(0, words.length ? 8 : section === "Here" ? 12 : 6)
        .map((one) => one.command),
    })).filter((group) => group.items.length);
  }, [commands, text]);
  const flat = groups.flatMap((group) => group.items);

  useEffect(() => {
    list.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  });

  const run = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    command.run();
  };

  return (
    <div className="palette-backdrop">
      <button type="button" className="palette-scrim" aria-label="Close" tabIndex={-1} onClick={onClose} />
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Search and commands"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            setAt((place) => Math.min(flat.length - 1, place + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setAt((place) => Math.max(0, place - 1));
          } else if (event.key === "Enter") {
            event.preventDefault();
            run(flat[at]);
          }
        }}
      >
        <div className="palette-search">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.75" />
            <path d="M10.5 10.5l3.25 3.25" />
          </svg>
          <input
            ref={field}
            className="palette-field"
            placeholder="Search topics, milestones, courses, and commands"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setAt(0);
            }}
          />
          <kbd>esc</kbd>
        </div>
        <div className="palette-list" ref={list}>
          {groups.map((group) => (
            <section key={group.section} className="palette-group">
              <h3>{group.section}</h3>
              {group.items.map((command) => {
                const index = flat.indexOf(command);
                return (
                  <button
                    key={command.id}
                    type="button"
                    aria-current={index === at}
                    className={index === at ? "on" : ""}
                    onMouseMove={() => setAt(index)}
                    onClick={() => run(command)}
                  >
                    <span className="palette-icon">{command.icon ?? <CommandIcon />}</span>
                    <span className="palette-label">{command.label}</span>
                    <span className="palette-hint">{command.hint}</span>
                    {command.keys ? <kbd>{command.keys}</kbd> : null}
                  </button>
                );
              })}
            </section>
          ))}
          {!flat.length ? <p className="palette-none">No results for “{text.trim()}”</p> : null}
        </div>
        <footer className="palette-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>↵</kbd> to open
          </span>
        </footer>
      </div>
    </div>
  );
}

function CommandIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className="command-icon">
      <path d="M4.5 3.5l3 3.5-3 3.5M8 10.5h2.5" />
    </svg>
  );
}
