//! The study side of Parameter: a learner working through a course.
//!
//! A [`Session`] takes a course loaded by `parameter-course`, the learner's
//! answers to it from the log, a clock, and a retention target. It replays
//! them with FSRS, chooses the next question, grades a reply with the course's own
//! check, and appends one line to the log. It never reads the course folder.
//!
//! The same course, log, clock, and target always give the same next
//! question. A model never chooses an interval, a prerequisite, or the next
//! task.

mod plan;
mod scheduler;
mod session;
mod study_file;

pub use plan::{Plan, matches};
pub use scheduler::{
    Answer, Deadline, Effort, Grade, Graph, Kind, Memory, Mode, Next, PASSES, Progress, Queued, Replay, Rules, Task,
    TopicSpec, TopicView, Why, graded, next_question, progress, recall_on,
};
pub use session::{
    CheckView, CourseSnapshot, CurvePoint, DayStats, HistoryAnswer, Outcome, QueueItem, Reply, Session, Stats, Status,
    Step, TopicCard, TopicHistory, TopicStats,
};
pub use study_file::{
    DEFAULT_PRIORITY, Milestone, READY_RECALL, RETENTION_BY_PRIORITY, StudyFile, Target, TopicChoice, TopicState,
};

use parameter_course::Error;

pub(crate) fn err(message: impl Into<String>) -> Error {
    Error::new(message)
}
