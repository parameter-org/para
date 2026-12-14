import { useKeys, useQuestion } from "parameter";
import { useState } from "react";
import { Checks } from "../../shared/Checks.tsx";

export default function Keys() {
  const { answer } = useQuestion();
  const [typed, setTyped] = useState("");
  const [fromField, setFromField] = useState(false);
  const [pressed, setPressed] = useState(false);
  useKeys((event) => {
    if (event.target instanceof HTMLInputElement) setFromField(true);
    if (event.key.toLowerCase() !== "k") return;
    setPressed(true);
    event.preventDefault();
  });
  const typedOk: [string, boolean | undefined] = [
    "a key typed into a text field does not reach the component",
    typed.toLowerCase().includes("k") ? !fromField : undefined,
  ];
  return (
    <>
      <input type="text" value={typed} onChange={(event) => setTyped(event.target.value)} aria-label="Type here" />
      <Checks results={[typedOk, ["<kbd>K</kbd> reaches the component", pressed ? true : undefined]]} />
      <button type="button" onClick={() => answer({ score: pressed && !fromField ? 1 : 0 })}>
        Done
      </button>
    </>
  );
}
