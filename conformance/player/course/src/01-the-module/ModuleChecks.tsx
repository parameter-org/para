import { useAttempt, useKeys } from "parameter";
import { Checks } from "../shared/Checks.tsx";

export default function ModuleChecks() {
  const attempt = useAttempt();
  useKeys(() => false);
  let submitIsQuiet = true;
  try {
    // In a lesson, submit does nothing.
    attempt.submit({ score: 1 });
  } catch {
    submitIsQuiet = false;
  }
  return (
    <Checks
      results={[
        ["`useAttempt` and `useKeys` are functions", typeof useAttempt === "function" && typeof useKeys === "function"],
        ["`done` is true in a lesson", attempt.done === true],
        ["`submit` is a function, and does nothing in a lesson", typeof attempt.submit === "function" && submitIsQuiet],
      ]}
    />
  );
}
