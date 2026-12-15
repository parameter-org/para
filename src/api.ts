// The commands of the app's own process. It holds every course of the person's library
// open at once, and asks from all of them.

import { invoke } from "@tauri-apps/api/core";
import type {
  AppSettings,
  CourseEntry,
  CourseSettings,
  CourseStats,
  CourseStep,
  CourseStudyView,
  CourseView,
  Example,
  Milestone,
  Outcome,
  PlanDraft,
  PlanSummary,
  QueueView,
  Reply,
  TopicChoice,
  TopicHistory,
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

/** Open and build every course of the library, and list them with what was found in each. */
export function libraryOpen(): Promise<CourseEntry[]> {
  return invoke<CourseEntry[]>("library_open");
}

/** Add the course in a folder to the library. Its entry says why when it cannot be added. */
export function libraryAdd(path: string): Promise<CourseEntry> {
  return invoke<CourseEntry>("library_add", { path });
}

/** Add a course that ships with the app to the library. */
export function libraryAddExample(name: string): Promise<CourseEntry> {
  return invoke<CourseEntry>("library_add_example", { name });
}

/** Take a course out of the library. Its answers stay in the log. */
export function libraryRemove(id: string, root: string | null): Promise<void> {
  return invoke<void>("library_remove", { id, root });
}

/** Every open course, with each topic and where it stands. */
export function librarySnapshots(): Promise<CourseView[]> {
  return invoke<CourseView[]>("library_snapshots");
}

/** The person's next question, from whichever course it is. */
export function loadStep(): Promise<CourseStep | null> {
  return invoke<CourseStep | null>("current_step");
}

export function submitAnswer(course: string, reply: Reply): Promise<Outcome> {
  return invoke<Outcome>("submit_answer", { course, reply });
}

/** Record that the lesson of `topic` was shown for `duration` seconds, when the learner leaves it. */
export function recordLesson(course: string, topic: string, duration: number): Promise<void> {
  return invoke<void>("record_lesson", { course, topic, duration });
}

/** The person's queue: everything they would be asked next, across courses, and what is set aside. */
export function queueView(): Promise<QueueView> {
  return invoke<QueueView>("queue_view");
}

/** Every plan: each course's own, then the learner's. */
export function planList(): Promise<PlanSummary[]> {
  return invoke<PlanSummary[]>("plan_list");
}

/** Study by a plan, or by every course when `id` is null. */
export function studyBy(id: string | null): Promise<void> {
  return invoke<void>("use_plan", { id });
}

export type TopicAction = "pin" | "unpin" | "skip" | "unskip" | "suspend" | "unsuspend" | "prefer" | "unprefer";

/** Change where a topic of a course stands in the queue. */
export function topicAction(course: string, topic: string, action: TopicAction): Promise<void> {
  return invoke<void>("topic_action", { course, topic, action });
}

/** Write a new plan of the learner's and study by it. Returns its id. */
export function savePlan(draft: PlanDraft): Promise<string> {
  return invoke<string>("save_plan", { draft });
}

/** The folder of the learner's own plans. */
export function plansFolder(): Promise<string> {
  return invoke<string>("plans_folder");
}

/** The learner's numbers for each course over the last `days` days. */
export function studyStats(days: number): Promise<CourseStats[]> {
  return invoke<CourseStats[]>("study_stats", { days });
}

/** What the learner wants of a course: priorities, order, later, notes, and milestones. */
export function courseStudy(course: string): Promise<CourseStudyView> {
  return invoke<CourseStudyView>("course_study", { course });
}

export function setTopicChoice(course: string, topic: string, choice: TopicChoice): Promise<CourseStudyView> {
  return invoke<CourseStudyView>("set_topic_choice", { course, topic, choice });
}

/** Put a course's topics in the learner's order, kept within each priority. */
export function setTopicOrder(course: string, order: string[]): Promise<CourseStudyView> {
  return invoke<CourseStudyView>("set_topic_order", { course, order });
}

export function setMilestones(course: string, milestones: Milestone[]): Promise<CourseStudyView> {
  return invoke<CourseStudyView>("set_milestones", { course, milestones });
}

/** One topic's answers and recall over time. */
export function topicHistory(course: string, topic: string): Promise<TopicHistory> {
  return invoke<TopicHistory>("topic_history", { course, topic });
}

/** A course's own priority, new topics and minutes a day, and retention. */
export function setCourseSettings(course: string, settings: CourseSettings): Promise<CourseStudyView> {
  return invoke<CourseStudyView>("set_course_settings", { course, settings });
}

/** The app's own settings, and where it keeps things. */
export function appSettings(): Promise<AppSettings> {
  return invoke<AppSettings>("app_settings");
}

/** Set the learner's retention target. Open the library again to use it. */
export function setRetention(value: number): Promise<void> {
  return invoke<void>("set_retention", { value });
}

/** Load the milestones in a file into a course, replacing any of the same title. */
export function loadMilestones(course: string, path: string): Promise<CourseStudyView> {
  return invoke<CourseStudyView>("load_milestones", { course, path });
}

/** Save one of a course's milestones to a file, to share. */
export function saveMilestone(course: string, title: string, path: string): Promise<void> {
  return invoke<void>("save_milestone", { course, title, path });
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
