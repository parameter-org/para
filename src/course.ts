// Getting the open course ready to show, and where its files are.
//
// A course is built once, when it is opened. MDX is compiled here, by the MDX project's
// own compiler. The compiled files go to the app's process, which resolves every import,
// compiles the components, and from then on serves each file of the course as a module
// at an address of its own. This file knows nothing about how a link resolves.

import { convertFileSrc } from "@tauri-apps/api/core";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { courseBuild, courseMdx, registerAppModules } from "./api";
import { compileMdx } from "./mdx";
import { courseModule } from "./runtime";
import type { CompiledMdx, Diagnostic } from "./types";

/** What a course gets for the three modules the app provides. */
const MODULES: Record<string, object> = { parameter: courseModule, react: React, "react/jsx-runtime": jsxRuntime };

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

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

/** Build the open course. Returns every lesson, prompt, snippet, or component that did not build. */
export async function prepareCourse(): Promise<Diagnostic[]> {
  // A built module imports `react` and `parameter` by name. The process serves those names,
  // and each one hands on the copy this page already has, so every lesson shares one React.
  (globalThis as { __parameter_modules?: unknown }).__parameter_modules = MODULES;
  await registerAppModules(
    Object.fromEntries(Object.entries(MODULES).map(([name, module]) => [name, Object.keys(module)])),
  );

  const failures: Diagnostic[] = [];
  const compiled: CompiledMdx[] = [];
  await Promise.all(
    (await courseMdx()).map(async ({ path, source }) => {
      try {
        compiled.push({ path, code: await compileMdx(source) });
      } catch (reason) {
        failures.push({ severity: "error", message: message(reason), path });
      }
    }),
  );
  performance.mark("parameter:compiled");
  failures.push(...(await courseBuild(compiled)));
  performance.mark("parameter:built");
  return failures.sort((left, right) => (left.path ?? "").localeCompare(right.path ?? ""));
}
