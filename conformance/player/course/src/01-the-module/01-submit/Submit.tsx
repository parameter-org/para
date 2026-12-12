import { useAttempt } from "parameter";
import { useState } from "react";
import { Checks } from "../../shared/Checks.tsx";

export default function Submit() {
  const { submit, done } = useAttempt();
  const [pressed, setPressed] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPressed(true);
          submit({ score: 1, response: "pressed" });
        }}
      >
        Submit a score of 1
      </button>
      <Checks results={[["`done` turns true after `submit`", pressed ? done : undefined]]} />
    </>
  );
}
