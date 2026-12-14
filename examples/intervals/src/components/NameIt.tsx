import { useKeys, useQuestion } from "parameter";
import Listen from "./Listen.tsx";
import "./NameIt.css";

// A listening question: play the notes, then pick what was heard. Picking the answer is
// a recall, and picking anything else is a miss. A digit picks the option in that place.
export default function NameIt({ notes, options, correct }: { notes: number[]; options: string[]; correct: string }) {
  const { answer, answered } = useQuestion();
  const pick = (option: string) => answer({ score: option === correct ? 1 : 0, response: option });

  useKeys((event) => {
    const option = options[Number(event.key) - 1];
    if (answered || !option) return;
    pick(option);
    event.preventDefault();
  });

  return (
    <div>
      <Listen notes={notes} />
      <div className="name-it" role="group" aria-label="Choices">
        {options.map((option, n) => (
          <button key={option} type="button" disabled={answered} onClick={() => pick(option)}>
            <kbd aria-hidden="true">{n + 1}</kbd>
            <span>{option}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
