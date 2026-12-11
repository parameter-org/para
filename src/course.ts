// Getting the open course ready to show, and where its files are.
//
// A course is built once, when it is opened. MDX is compiled here, by the MDX project's
// own compiler. The compiled files go to the app's process, which resolves every import,
// compiles the components, and from then on serves each file of the course as a module
// at an address of its own. This file knows nothing about how a link resolves.

import { convertFileSrc } from "@tauri-apps/api/core";
import { courseBuild, courseMdx } from "./api";
import type { Request, Response } from "./mdx.worker";
import type { CompiledMdx, Diagnostic } from "./types";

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

/**
 * Compile every body in a pool of workers, a few at a time on each. A worker is started for
 * one course and stopped when it is built.
 */
async function compileAll(sources: { path: string; source: string }[]): Promise<Map<string, Response>> {
  const size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1, sources.length));
  const workers = Array.from(
    { length: size },
    () => new Worker(new URL("./mdx.worker.ts", import.meta.url), { type: "module" }),
  );
  const results = new Map<string, Response>();
  try {
    await Promise.all(
      workers.map(async (worker, index) => {
        for (let next = index; next < sources.length; next += size) {
          const reply = await new Promise<Response>((resolve, reject) => {
            worker.onmessage = (event: MessageEvent<Response>) => resolve(event.data);
            worker.onerror = (event) => reject(new Error(event.message));
            worker.postMessage({ id: next, source: sources[next].source } satisfies Request);
          });
          results.set(sources[next].path, reply);
        }
      }),
    );
  } finally {
    for (const worker of workers) worker.terminate();
  }
  return results;
}

/** Build the open course. Returns every lesson, prompt, snippet, or component that did not build. */
export async function prepareCourse(): Promise<Diagnostic[]> {
  const failures: Diagnostic[] = [];
  const compiled: CompiledMdx[] = [];
  for (const [path, reply] of await compileAll(await courseMdx())) {
    if ("code" in reply) compiled.push({ path, code: reply.code });
    else failures.push({ severity: "error", message: reply.error, path });
  }
  performance.mark("parameter:compiled");
  failures.push(...(await courseBuild(compiled)));
  performance.mark("parameter:built");
  return failures.sort((left, right) => (left.path ?? "").localeCompare(right.path ?? ""));
}
