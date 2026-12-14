// Shows one MDX body: a lesson or a question's prompt. The course was built when it was
// opened, and every file in it is a module with an address. Showing a body is importing
// its module and rendering the component it exports.

import * as React from "react";
import { courseUrl } from "./course";

type Body = React.ComponentType<{ components?: Record<string, unknown> }>;

// One lazy component for each body, by its address, so a body that is opened again does not wait.
const bodies = new Map<string, React.LazyExoticComponent<Body>>();

function bodyAt(course: string, path: string): React.LazyExoticComponent<Body> {
  const url = courseUrl(course, path);
  let body = bodies.get(url);
  if (!body) {
    body = React.lazy(async () => {
      const module = (await import(/* @vite-ignore */ url)) as { default?: unknown };
      performance.mark("parameter:shown");
      if (typeof module.default !== "function") throw new Error("it is not something that can be shown");
      return { default: module.default as Body };
    });
    bodies.set(url, body);
  }
  return body;
}

/** Shows what went wrong in place of a body that did not load or threw while rendering. */
class Boundary extends React.Component<{ path: string; children: React.ReactNode }, { failed: string | null }> {
  state = { failed: null as string | null };
  static getDerivedStateFromError(reason: unknown) {
    return { failed: reason instanceof Error ? reason.message : String(reason) };
  }
  render() {
    if (this.state.failed == null) return this.props.children;
    return (
      <p className="error" role="alert">
        {this.props.path} could not be shown: {this.state.failed}
      </p>
    );
  }
}

/** One lesson or prompt of a course. `path` is the course path of its file. */
export const CourseContent = React.memo(function CourseContent({ course, path }: { course: string; path: string }) {
  const Body = bodyAt(course, path);
  return (
    <Boundary key={`${course}/${path}`} path={path}>
      <React.Suspense fallback={null}>
        <Body />
      </React.Suspense>
    </Boundary>
  );
});
