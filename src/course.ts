// Getting the open course ready to show, and where its files are.
//
// A course is built once, when it is opened, in the app's process, by Parameter's builder:
// every lesson, prompt, and component compiled, and every import resolved. From then on the
// process serves each file of the course as a module at an address of its own. This file
// knows nothing about how a link resolves.

import { convertFileSrc } from "@tauri-apps/api/core";
import { courseBuild } from "./api";
import type { Diagnostic } from "./types";

// The root of the `course` scheme, which is written differently on each platform.
const BASE = convertFileSrc("", "course");

/** The address of one file of the open course. `path` is relative to the course. */
export function courseUrl(path: string): string {
  return BASE + path.split("/").map(encodeURIComponent).join("/");
}

/** The address a link in a course file leads to. `from` is the file the link is written in. */
export function linkUrl(from: string, link: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) return link;
  if (link.startsWith("@course/")) return courseUrl(link.slice("@course/".length));
  return new URL(link, courseUrl(from)).href;
}

/** Build the open course. Returns every lesson, prompt, snippet, or component that did not build. */
export async function prepareCourse(): Promise<Diagnostic[]> {
  const failures = await courseBuild();
  performance.mark("parameter:built");
  return failures.sort((left, right) => (left.path ?? "").localeCompare(right.path ?? ""));
}
