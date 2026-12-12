import { useAttempt } from "parameter";

export default function Twice() {
  const { submit } = useAttempt();
  return (
    <button
      type="button"
      onClick={() => {
        submit({ score: 1, response: "first" });
        submit({ score: 0, response: "second" });
      }}
    >
      Report twice
    </button>
  );
}
