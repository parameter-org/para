import { useKeys, useQuestion } from "parameter";
import { Checks } from "../shared/Checks.tsx";

export default function ModuleChecks() {
  const question = useQuestion();
  useKeys(() => false);
  let answerIsQuiet = true;
  try {
    // In a lesson, answer does nothing.
    question.answer({ score: 1 });
  } catch {
    answerIsQuiet = false;
  }
  return (
    <Checks
      results={[
        ["`useQuestion` and `useKeys` are functions", typeof useQuestion === "function" && typeof useKeys === "function"],
        ["`answered` is true in a lesson", question.answered === true],
        ["`answer` is a function, and does nothing in a lesson", typeof question.answer === "function" && answerIsQuiet],
      ]}
    />
  );
}
