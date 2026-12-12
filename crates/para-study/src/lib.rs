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

mod scheduler;
mod session;

pub use scheduler::{
    Attempt, Effort, Grade, Graph, Kind, Memory, Next, PASSES, Progress, Replay, Task, TopicSpec, TopicView, graded,
    next_question, progress,
};
pub use session::{CheckView, CourseSnapshot, Outcome, Reply, Session, Status, Step, TopicCard};

use parameter_course::Error;

pub(crate) fn err(message: impl Into<String>) -> Error {
    Error::new(message)
}
