// The commands of the app's own process. A course is opened once, and every command
// after that works on the open course.

import { invoke } from "@tauri-apps/api/core";
import type { CompiledMdx, CourseBody, CourseSnapshot, Diagnostic, Example, Outcome, Reply, Step } from "./types";

export function explain(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "Something in the course folder could not be read.";
}

export function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** The courses that ship with the app. */
export function listExamples(): Promise<Example[]> {
  return invoke<Example[]>("list_examples");
}

/** Open a course that ships with the app. Returns what the pass over it found. */
export function openExample(name: string): Promise<Diagnostic[]> {
  return invoke<Diagnostic[]>("open_example", { name });
}

/** Open the course in a folder. Returns what the pass over it found. */
export function openCourse(path: string): Promise<Diagnostic[]> {
  return invoke<Diagnostic[]>("open_course", { path });
}

/** Open the course that was open last. Null when there is none. */
export function reopenCourse(): Promise<Diagnostic[] | null> {
  return invoke<Diagnostic[] | null>("reopen_course");
}

export function closeCourse(): Promise<void> {
  return invoke<void>("close_course");
}

export function loadCourse(): Promise<CourseSnapshot> {
  return invoke<CourseSnapshot>("course_snapshot");
}

export function loadStep(): Promise<Step | null> {
  return invoke<Step | null>("current_step");
}

export function submitAttempt(reply: Reply): Promise<Outcome> {
  return invoke<Outcome>("submit_attempt", { reply });
}

/** Every MDX file of the open course: each lesson, prompt, and snippet. */
export function courseMdx(): Promise<CourseBody[]> {
  return invoke<CourseBody[]>("course_mdx");
}

/** Hand over the compiled MDX. The process links it and compiles the components. Returns what failed. */
export function courseBuild(compiled: CompiledMdx[]): Promise<Diagnostic[]> {
  return invoke<Diagnostic[]>("course_build", { compiled });
}

export function registerAppModules(modules: Record<string, string[]>): Promise<void> {
  return invoke<void>("register_app_modules", { modules });
}

export function smokeEnabled(): Promise<boolean> {
  return invoke<boolean>("smoke_enabled");
}

export function smokeReport(passed: boolean, report: string): Promise<void> {
  return invoke<void>("smoke_report", { passed, report });
}
