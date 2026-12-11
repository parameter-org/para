import { useAttempt, useKeys } from "parameter";
import Listen from "./Listen.tsx";
import "./NameIt.css";

// A listening question: play the notes, then pick what was heard. Picking the answer is
// a recall, and picking anything else is a miss. A digit picks the option in that place.
export default function NameIt({ notes, options, answer }: { notes: number[]; options: string[]; answer: string }) {
  const { submit, done } = useAttempt();
  const pick = (option: string) => submit({ score: option === answer ? 1 : 0, response: option });

  useKeys((event) => {
    const option = options[Number(event.key) - 1];
    if (done || !option) return false;
    pick(option);
    return true;
  });

  return (
    <div>
      <Listen notes={notes} />
      <div className="name-it" role="group" aria-label="Choices">
        {options.map((option, n) => (
          <button key={option} type="button" disabled={done} onClick={() => pick(option)}>
            <kbd aria-hidden="true">{n + 1}</kbd>
            <span>{option}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
