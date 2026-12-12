import { useQuestion } from "parameter";
import { useState } from "react";
import { Checks } from "../../shared/Checks.tsx";

export default function Answer() {
  const { answer, answered } = useQuestion();
  const [pressed, setPressed] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPressed(true);
          answer({ score: 1, response: "pressed" });
        }}
      >
        Answer with a score of 1
      </button>
      <Checks results={[["`answered` turns true after `answer`", pressed ? answered : undefined]]} />
    </>
  );
}
