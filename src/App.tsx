// The app: open the person's library, every course in it at once, then the places around
// them. A course with a problem is listed in the library with what is wrong, and is not
// studied until it is fixed.

import { useCallback, useEffect, useState } from "react";
import { explain, inTauri, libraryOpen, librarySnapshots } from "./api";
import { Shell } from "./Shell";
import type { CourseEntry, CourseView } from "./types";

export function App() {
  const [entries, setEntries] = useState<CourseEntry[] | null>(null);
  const [courses, setCourses] = useState<CourseView[]>([]);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!inTauri()) return;
    // The self-check is part of a development build only.
    if (import.meta.env.DEV) void import("./smoke").then(({ smoke }) => smoke());
    (async () => {
      // Every course is read, checked, and built in the process before anything is shown.
      const opened = await libraryOpen();
      performance.mark("parameter:opened");
      const views = await librarySnapshots();
      performance.mark("parameter:ready");
      setCourses(views);
      setEntries(opened);
    })().catch((reason) => setFailed(explain(reason)));
  }, []);

  // Re-read the courses after each logged answer or change to the queue, so what a card
  // says about the schedule, and every list, is current.
  const refresh = useCallback(async () => setCourses(await librarySnapshots()), []);

  // Adding or removing a course reloads the page, so no module of a course that left is
  // still loaded, and every course that joined is built and served.
  const reopen = useCallback(() => window.location.reload(), []);

  if (!inTauri()) return <p className="quiet center">This screen runs inside the Parameter window.</p>;
  if (failed) {
    return (
      <p className="banner" role="alert">
        {failed}
      </p>
    );
  }
  if (!entries) return null;
  return <Shell courses={courses} entries={entries} onRefresh={refresh} onLibraryChanged={reopen} />;
}
