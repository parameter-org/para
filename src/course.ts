// Where the courses' files are.
//
// Each course is built once, when the library opens, in the app's process, by Parameter's
// builder: every lesson, prompt, and component compiled, and every import resolved. From
// then on the process serves each file as a module at an address of its own, under the
// course's id, so two courses never share an address. A Markdown image is an import too,
// so nothing here resolves a path.

import { convertFileSrc } from "@tauri-apps/api/core";

// The root of the `course` scheme, which is written differently on each platform.
const BASE = convertFileSrc("", "course");

/** The address of one file of a course. `path` is relative to the course. */
export function courseUrl(course: string, path: string): string {
  return `${BASE}${course}/${path.split("/").map(encodeURIComponent).join("/")}`;
}
