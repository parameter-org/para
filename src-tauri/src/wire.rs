//! The values the app's process and its page pass each other that come from
//! the Parameter crates. The crates know nothing of a page or of TypeScript,
//! so the app keeps its own copies, with the same JSON shape, and writes
//! their TypeScript types from these.

use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, Clone, Copy, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    /// The app does not open the course.
    Error,
    /// The app opens the course. The author probably did not mean this.
    Warning,
}

/// One thing wrong with a course, and the file it is in.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct Diagnostic {
    pub severity: Severity,
    pub message: String,
    /// Path relative to the course root, using `/`.
    pub path: Option<String>,
}

impl From<parameter_course::Diagnostic> for Diagnostic {
    fn from(found: parameter_course::Diagnostic) -> Self {
        Diagnostic {
            severity: match found.severity {
                parameter_course::Severity::Error => Severity::Error,
                parameter_course::Severity::Warning => Severity::Warning,
            },
            message: found.message,
            path: found.path,
        }
    }
}

/// The diagnostics a crate found, as the page reads them.
pub fn diagnostics(found: Vec<parameter_course::Diagnostic>) -> Vec<Diagnostic> {
    found.into_iter().map(Diagnostic::from).collect()
}
