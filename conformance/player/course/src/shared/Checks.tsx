// One line per check. `ok` is undefined while a check is still waiting on something.
export type Result = boolean | undefined;

export function Checks({ results }: { results: [string, Result][] }) {
  return (
    <ul>
      {results.map(([name, ok]) => {
        const state = ok === undefined ? "waiting" : ok ? "pass" : "fail";
        return (
          <li key={name} data-conformance={state}>
            <strong>{state}</strong>: {name}
          </li>
        );
      })}
    </ul>
  );
}
