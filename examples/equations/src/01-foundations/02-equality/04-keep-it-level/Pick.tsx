import { useKeys, useQuestion } from "parameter";

// One button per option. The answer scores 1 and anything else 0, and the option picked
// is the response, for the log. A digit
// picks the option in that place, which is the keyboard handed to this component.
export default function Pick({ options, correct }: { options: string[]; correct: string }) {
  const { answer, answered } = useQuestion();
  const pick = (option: string) => answer({ score: option === correct ? 1 : 0, response: option });

  useKeys((event) => {
    const option = options[Number(event.key) - 1];
    if (answered || !option) return;
    pick(option);
    event.preventDefault();
  });

  return (
    <div className="choices" role="group" aria-label="Choices">
      {options.map((option, n) => (
        <button key={option} type="button" disabled={answered} onClick={() => pick(option)}>
          <kbd aria-hidden="true">{n + 1}</kbd>
          <span>{option}</span>
        </button>
      ))}
    </div>
  );
}
