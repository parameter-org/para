// A choice of one from a few, as Linear and the system draw a pop-up button: the choice and a
// chevron, opening a small menu with a check on the current one. Arrows move, Enter or Space
// picks, Escape closes.

import { useEffect, useRef, useState } from "react";

export interface Option<T> {
  value: T;
  label: string;
  /** Drawn before the label, in the button and the menu. */
  icon?: React.ReactNode;
}

export function Select<T extends string | number | null>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  /** What is being chosen, for a screen reader. */
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const current = options.find((option) => option.value === value) ?? options[0];

  const show = () => {
    setAt(
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    );
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  const pick = (option: Option<T> | undefined) => {
    if (option) onChange(option.value);
    setOpen(false);
    button.current?.focus();
  };

  return (
    <div className={className ? `select ${className}` : "select"} ref={box}>
      <button
        ref={button}
        type="button"
        className="select-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current?.label ?? ""}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(event) => {
          if (!open) {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              show();
            }
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            button.current?.focus();
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            setAt((place) => Math.min(options.length - 1, place + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setAt((place) => Math.max(0, place - 1));
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            pick(options[at]);
          }
        }}
      >
        {current?.icon}
        <span>{current?.label}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2.5 4l2.5 2.5L7.5 4" />
        </svg>
      </button>
      {open ? (
        <div className="select-menu" role="listbox" aria-label={label}>
          {options.map((option, index) => (
            <button
              key={String(option.value)}
              type="button"
              role="option"
              aria-selected={option.value === value}
              className={index === at ? "on" : ""}
              onMouseEnter={() => setAt(index)}
              onClick={() => pick(option)}
            >
              <span className="select-check" aria-hidden="true">
                {option.value === value ? "✓" : ""}
              </span>
              {option.icon}
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
