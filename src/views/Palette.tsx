// The command palette: Cmd or Ctrl with K, from anywhere. Type to find a command, a plan,
// or a topic to practise; arrows move, Enter runs, Escape closes.

import { useEffect, useMemo, useRef, useState } from "react";

export interface Command {
  id: string;
  label: string;
  /** A word or two beside the label: what kind of command it is. */
  hint: string;
  /** The key that does it without the palette, shown beside it so it is learned. */
  keys?: string;
  run: () => void;
}

export function Palette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => field.current?.focus(), []);

  const shown = useMemo(() => {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return commands
      .filter((command) => {
        const haystack = `${command.label} ${command.hint}`.toLowerCase();
        return words.every((word) => haystack.includes(word));
      })
      .slice(0, 50);
  }, [commands, text]);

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
        aria-label="Commands"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            setAt((place) => Math.min(shown.length - 1, place + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setAt((place) => Math.max(0, place - 1));
          } else if (event.key === "Enter") {
            event.preventDefault();
            run(shown[at]);
          }
        }}
      >
        <input
          ref={field}
          className="palette-field"
          placeholder="Search"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setAt(0);
          }}
        />
        <ul className="palette-list">
          {shown.map((command, index) => (
            <li key={command.id}>
              <button
                type="button"
                aria-current={index === at}
                className={index === at ? "on" : ""}
                onMouseEnter={() => setAt(index)}
                onClick={() => run(command)}
              >
                <span>{command.label}</span>
                <span className="hint">
                  {command.hint}
                  {command.keys ? <kbd>{command.keys}</kbd> : null}
                </span>
              </button>
            </li>
          ))}
          {!shown.length ? <li className="quiet">No results</li> : null}
        </ul>
      </div>
    </div>
  );
}
