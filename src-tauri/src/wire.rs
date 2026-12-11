//! The values the app's process and its page pass each other that come from
//! the Parameter crates. The crates know nothing of a page or of TypeScript,
//! so the app keeps its own copies, with the same JSON shape, and writes
//! their TypeScript types from these.

use serde::{Deserialize, Serialize};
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

/// One MDX file of a course: a lesson, a prompt, or a snippet.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct CourseBody {
    /// The file, relative to the course.
    pub path: String,
    /// Its text.
    pub source: String,
}

impl From<parameter_course::CourseBody> for CourseBody {
    fn from(body: parameter_course::CourseBody) -> Self {
        CourseBody {
            path: body.path,
            source: body.source,
        }
    }
}

/// One MDX file after the page's MDX compiler: the file it came from, and the
/// JavaScript the compiler produced.
#[derive(Debug, Clone, Deserialize, TS)]
#[ts(export)]
pub struct CompiledMdx {
    pub path: String,
    pub code: String,
}

impl From<CompiledMdx> for parameter_compiler::CompiledMdx {
    fn from(compiled: CompiledMdx) -> Self {
        parameter_compiler::CompiledMdx {
            path: compiled.path,
            code: compiled.code,
        }
    }
}
