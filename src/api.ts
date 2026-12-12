// The commands of the app's own process. A course is opened once, and every command
// after that works on the open course.

import { invoke } from "@tauri-apps/api/core";
import type { CourseSnapshot, Diagnostic, Example, Outcome, Reply, Step } from "./types";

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

export function submitAnswer(reply: Reply): Promise<Outcome> {
  return invoke<Outcome>("submit_answer", { reply });
}

/** Record that the lesson of `topic` was shown for `duration` seconds, when the learner leaves it. */
export function recordLesson(topic: string, duration: number): Promise<void> {
  return invoke<void>("record_lesson", { topic, duration });
}

/** Build the open course in the app's process. Returns every file that did not build. */
export function courseBuild(): Promise<Diagnostic[]> {
  return invoke<Diagnostic[]>("course_build");
}

export function smokeEnabled(): Promise<boolean> {
  return invoke<boolean>("smoke_enabled");
}

export function smokeConformanceCourse(): Promise<string | null> {
  return invoke<string | null>("smoke_conformance_course");
}

export function smokeReport(passed: boolean, report: string): Promise<void> {
  return invoke<void>("smoke_report", { passed, report });
}
