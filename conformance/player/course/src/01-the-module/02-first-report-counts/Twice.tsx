import { useQuestion } from "parameter";

export default function Twice() {
  const { answer } = useQuestion();
  return (
    <button
      type="button"
      onClick={() => {
        answer({ score: 1, response: "first" });
        answer({ score: 0, response: "second" });
      }}
    >
      Answer twice
    </button>
  );
}
