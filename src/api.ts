// The commands of the app's own process. A course is opened once, and every command
// after that works on the open course.

import { invoke } from "@tauri-apps/api/core";
import type {
  CourseSnapshot,
  Diagnostic,
  Example,
  Outcome,
  PlanDraft,
  PlanSummary,
  QueueView,
  Reply,
  Stats,
  Step,
} from "./types";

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

/** The queue: everything the scheduler would ask next, in order, and what is set aside. */
export function queueView(): Promise<QueueView> {
  return invoke<QueueView>("queue_view");
}

/** Every plan for the open course: the course's own, then the learner's. */
export function planList(): Promise<PlanSummary[]> {
  return invoke<PlanSummary[]>("plan_list");
}

/** Study by a plan, or by the whole course when `id` is null. */
export function studyBy(id: string | null): Promise<void> {
  return invoke<void>("use_plan", { id });
}

export type TopicAction = "pin" | "unpin" | "skip" | "unskip" | "suspend" | "unsuspend" | "prefer" | "unprefer";

/** Change where a topic stands in the queue. */
export function topicAction(topic: string, action: TopicAction): Promise<void> {
  return invoke<void>("topic_action", { topic, action });
}

/** Write a new plan of the learner's and study by it. Returns its id. */
export function savePlan(draft: PlanDraft): Promise<string> {
  return invoke<string>("save_plan", { draft });
}

/** The folder of the learner's own plans. */
export function plansFolder(): Promise<string> {
  return invoke<string>("plans_folder");
}

/** The learner's numbers for the open course over the last `days` days. */
export function studyStats(days: number): Promise<Stats> {
  return invoke<Stats>("study_stats", { days });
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
