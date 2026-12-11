// The app: open a course, build it, list what is wrong with it, then study.
//
// The page shows one course for as long as it lives. Choosing another course opens it and
// reloads the page, so no module of the course before it is still loaded.

import { open as chooseFolder } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useState } from "react";
import { closeCourse, explain, inTauri, listExamples, loadCourse, openCourse, openExample, reopenCourse } from "./api";
import { prepareCourse } from "./course";
import { Session } from "./Session";
import type { CourseSnapshot, Diagnostic, Example } from "./types";

const broken = (found: Diagnostic[]) => found.some((item) => item.severity === "error");

function Report({ items, aside }: { items: Diagnostic[]; aside: boolean }) {
  return (
    <ul className={aside ? "report aside" : "report"} aria-label="Course validation">
      {items.map((item) => (
        <li key={`${item.path} ${item.message}`}>
          <span className="kind">{item.severity}</span>
          {item.message}
          {item.path ? <span className="where">{item.path}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** The courses to choose from: the ones that ship with the app, and any folder. */
function Chooser({ onProblems }: { onProblems: (found: Diagnostic[]) => void }) {
  const [examples, setExamples] = useState<Example[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    listExamples().then(setExamples, (reason) => setFailed(explain(reason)));
  }, []);

  // A course that opens is remembered, so the page that loads next starts in it.
  async function pick(opening: () => Promise<Diagnostic[] | null>) {
    setBusy(true);
    setFailed(null);
    try {
      const found = await opening();
      if (found == null) return;
      if (broken(found)) onProblems(found);
      else window.location.reload();
    } catch (reason) {
      setFailed(explain(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="work">
      <h1 className="prompt">Choose a course</h1>
      <div className="choices courses">
        {examples.map((example) => (
          <button
            key={example.name}
            type="button"
            disabled={busy}
            onClick={() => pick(() => openExample(example.name))}
          >
            <span>{example.title}</span>
            {example.description ? <span className="label">{example.description}</span> : null}
          </button>
        ))}
      </div>
      <div className="actions">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            pick(async () => {
              const folder = await chooseFolder({ directory: true, title: "Open a course folder" });
              return folder ? openCourse(folder) : null;
            })
          }
        >
          Open a course folder…
        </button>
      </div>
      {failed ? (
        <p className="error" role="alert">
          {failed}
        </p>
      ) : null}
    </main>
  );
}

type Stage = "starting" | "choosing" | "refused" | "studying";

export function App() {
  const [stage, setStage] = useState<Stage>("starting");
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [snapshot, setSnapshot] = useState<CourseSnapshot | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!inTauri()) return;
    // The self-check is part of a development build only.
    if (import.meta.env.DEV) void import("./smoke").then(({ smoke }) => smoke());
    (async () => {
      // The pass over the folder comes first. Then the course is built, and a lesson or a
      // question that does not build is listed the same way. Either stops the session.
      let found = await reopenCourse();
      performance.mark("parameter:opened");
      if (found == null) return setStage("choosing");
      if (!broken(found)) found = [...found, ...(await prepareCourse())];
      setDiagnostics(found);
      if (broken(found)) return setStage("refused");
      const course = await loadCourse();
      performance.mark("parameter:ready");
      document.title = `${course.title} · Parameter`;
      setSnapshot(course);
      setStage("studying");
    })().catch((reason) => setFailed(explain(reason)));
  }, []);

  // Re-read the course after each logged attempt, so the schedule shown on a card is current.
  const refresh = useCallback(async () => setSnapshot(await loadCourse()), []);

  const leave = useCallback(() => {
    closeCourse().then(
      () => window.location.reload(),
      (reason) => setFailed(explain(reason)),
    );
  }, []);

  if (!inTauri()) return <p className="quiet center">This screen runs inside the Parameter window.</p>;
  if (failed) {
    return (
      <p className="banner" role="alert">
        {failed}
      </p>
    );
  }
  if (stage === "starting") return null;
  if (stage === "choosing") {
    return (
      <Chooser
        onProblems={(found) => {
          setDiagnostics(found);
          setStage("refused");
        }}
      />
    );
  }
  if (stage === "refused" || !snapshot) {
    return (
      <main className="work">
        <h1 className="prompt">This course has problems</h1>
        <Report items={diagnostics} aside={false} />
        <div className="actions">
          <button type="button" className="primary" onClick={() => window.location.reload()}>
            Try again
          </button>
          <button type="button" className="text" onClick={leave}>
            Choose another course
          </button>
        </div>
      </main>
    );
  }
  return (
    <>
      <button type="button" className="text switch" onClick={leave}>
        Courses
      </button>
      {diagnostics.length ? <Report items={diagnostics} aside /> : null}
      <Session topics={snapshot.topics} onLogged={refresh} />
    </>
  );
}
