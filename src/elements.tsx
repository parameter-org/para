// The question elements a player gives a question's own file, as the player specification
// says: `<Choice>` with its `<Option>`s, and `<Input>`. Each draws where the course wrote
// it, and answers through the card it is on. They grade nothing: the app's process grades
// from the file, so `correct` and `answer` here only show the answer once it is given.

import { Children, createContext, isValidElement, type ReactElement, type ReactNode, useContext } from "react";

/** What the card a question is on lets its elements do. */
export interface Asking {
  /** Whether the learner can still answer. */
  open: boolean;
  /** The answer was graded, so the right answer is shown. */
  settled: boolean;
  busy: boolean;
  /** The place of the option the learner picked, from 0. */
  picked: number | null;
  text: string;
  setText(text: string): void;
  pick(index: number): void;
  /** Send what is typed. */
  submit(): void;
}

export const AskingContext = createContext<Asking | null>(null);

function Key({ children }: { children: string }) {
  return <kbd aria-hidden="true">{children}</kbd>;
}

export interface OptionProps {
  correct?: boolean;
  children?: ReactNode;
}

/** One option of a `<Choice>`. It is drawn by the choice it is in. */
export function Option({ children }: OptionProps) {
  return <>{children}</>;
}

export function Choice({ children }: { children?: ReactNode }) {
  const asking = useContext(AskingContext);
  const options = Children.toArray(children).filter(
    (child): child is ReactElement<OptionProps> => isValidElement(child) && child.type === Option,
  );
  const settled = asking?.settled ?? false;
  return (
    <div className={settled ? "choices settled" : "choices"} role="group" aria-label="Options">
      {options.map((option, n) => {
        const right = settled && option.props.correct === true;
        const picked = asking?.picked === n;
        const classes = [picked && "picked", right && "right", settled && picked && !right && "wrong"]
          .filter(Boolean)
          .join(" ");
        return (
          <button
            key={option.key ?? n}
            type="button"
            className={classes}
            aria-keyshortcuts={n < 9 ? String(n + 1) : undefined}
            disabled={!asking?.open || asking.busy}
            onClick={() => asking?.pick(n)}
          >
            {settled ? (
              <span className="mark" aria-hidden="true">
                {right ? "✓" : picked ? "✗" : ""}
              </span>
            ) : n < 9 ? (
              <Key>{String(n + 1)}</Key>
            ) : null}
            <span>{option.props.children}</span>
            {settled && picked ? <span className="label">your pick</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function Input(_: { answer: string | string[] }) {
  const asking = useContext(AskingContext);
  if (!asking) return <input className="line field" aria-label="Answer" disabled />;
  return (
    <input
      className="line field"
      aria-label="Answer"
      value={asking.text}
      disabled={!asking.open}
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      size={Math.max(8, asking.text.length + 2)}
      onChange={(event) => asking.setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.metaKey && !event.ctrlKey && !event.nativeEvent.isComposing) {
          event.preventDefault();
          asking.submit();
        }
      }}
    />
  );
}

/** What a question's body is given, as MDX gives a body components. */
export const questionElements = { Choice, Option, Input };
