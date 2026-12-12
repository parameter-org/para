use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use para_study::{CourseSnapshot, Outcome, Reply, Session, Step};
use parameter_compiler::{Addresses, build_course};
use parameter_course::{Course, Diagnostic, FileKind, MANIFEST, Severity, load_course};
use parameter_log::{Home, Log, Writer};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use serde::Serialize;
use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager, State};
use ts_rs::TS;

use crate::settings;
use crate::wire;

/// The course that is open, in memory. Every command after opening works on
/// this course and on no other.
pub struct OpenCourse {
    /// The course, loaded by the course side, and the learner's log replayed
    /// against it by the study side.
    pub session: Session,
    /// Built modules by course path: each lesson, prompt, snippet, and
    /// component, compiled and linked. Filled once, when the course is built.
    pub modules: BTreeMap<String, String>,
}

#[derive(Default)]
pub struct Open(pub Mutex<Option<OpenCourse>>);

const UNAVAILABLE: &str = "the open course is not available";

fn with_open<T>(open: &State<Open>, action: impl FnOnce(&mut OpenCourse) -> Result<T, String>) -> Result<T, String> {
    let mut guard = open.0.lock().map_err(|_| UNAVAILABLE)?;
    action(guard.as_mut().ok_or("no course is open")?)
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

/// Print what is wrong with a course where its author will look first.
fn print(diagnostics: &[Diagnostic]) {
    for diagnostic in diagnostics {
        let severity = match diagnostic.severity {
            Severity::Error => "error",
            Severity::Warning => "warning",
        };
        match &diagnostic.path {
            Some(path) => eprintln!("{severity}: {}\n  --> {path}", diagnostic.message),
            None => eprintln!("{severity}: {}", diagnostic.message),
        }
    }
}

/// How a built module addresses what it imports, for the page. Every address
/// is a path on the `course` scheme, so the page's own module loader follows
/// it.
pub struct Web;

impl Addresses for Web {
    fn course(&self, _importer: &str, path: &str, kind: FileKind) -> String {
        match kind {
            // A script cannot import a picture. It imports a module that
            // says where the picture is.
            FileKind::Media(_) => format!("/{}?module", encode(path)),
            _ => format!("/{}", encode(path)),
        }
    }

    /// A module Para provides is written by its name. The import map in
    /// index.html says where each name is, so a course shares the page's own
    /// React and the `parameter` module.
    fn app(&self, _importer: &str, module: &str) -> String {
        module.to_string()
    }
}

/// Everything in a URL path is escaped but letters, digits, and these.
const PATH: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'~')
    .remove(b'/');

/// A course path as the path of a URL.
pub fn encode(path: &str) -> String {
    utf8_percent_encode(path, PATH).to_string()
}

/// The learner's log: the folder every Parameter player on this device
/// shares. A self-check keeps one of its own, so that what it answers is not
/// the learner's.
fn log_home(app: &AppHandle) -> Result<Home, String> {
    if settings::self_check() {
        return Ok(Home::at(settings::data_dir(app)?.join("parameter")));
    }
    Home::find().map_err(|error| error.to_string())
}

/// Where the course in `root` comes from. A course that ships with the app
/// comes from this repository, so its progress is the same in a release as
/// in a development build, which reads it from the checkout.
fn source_of(app: &AppHandle, root: &Path) -> String {
    if let Ok(examples) = examples_dir(app).and_then(|dir| std::fs::canonicalize(dir).map_err(|e| e.to_string()))
        && let Ok(inside) = root.strip_prefix(&examples)
        && let Some(folder) = inside
            .to_str()
            .filter(|folder| !folder.is_empty() && !folder.contains('/'))
    {
        return format!("{EXAMPLES_SOURCE}/{folder}");
    }
    parameter_course::source(root)
}

/// The version of the course in `root` that the log records: for a course
/// that ships with the app, the commit of Parameter it was copied from, which
/// `npm run sync` writes in `examples/VERSION`; for any other, the commit its
/// checkout is at.
fn version_of(app: &AppHandle, root: &Path) -> Option<String> {
    let examples = examples_dir(app).ok().and_then(|dir| std::fs::canonicalize(dir).ok());
    if let Some(examples) = examples
        && root.starts_with(&examples)
    {
        let text = std::fs::read_to_string(examples.join("VERSION")).ok()?;
        return Some(text.trim().to_string()).filter(|version| !version.is_empty());
    }
    parameter_course::revision(root)
}

/// The repository the example courses come from.
const EXAMPLES_SOURCE: &str = "github.com/parameter-org/parameter/examples";

/// The courses that ship with the app. A development build reads them from
/// the source tree, so an edit shows without a rebuild.
fn examples_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if cfg!(debug_assertions) {
        return Ok(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../examples"));
    }
    app.path()
        .resolve("examples", BaseDirectory::Resource)
        .map_err(|error| error.to_string())
}

#[derive(Serialize, TS)]
#[ts(export)]
pub struct Example {
    name: String,
    title: String,
    description: String,
}

/// The courses that ship with the app, by name.
#[tauri::command]
pub fn list_examples(app: AppHandle) -> Result<Vec<Example>, String> {
    let mut found = Vec::new();
    let Ok(entries) = std::fs::read_dir(examples_dir(&app)?) else {
        return Ok(found);
    };
    for entry in entries.flatten() {
        let Some(name) = entry.file_name().to_str().map(str::to_string) else {
            continue;
        };
        if let Ok(course) = load_course(&entry.path()) {
            found.push(Example {
                name,
                title: course.title,
                description: course.description,
            });
        }
    }
    found.sort_by(|left, right| left.title.cmp(&right.title));
    Ok(found)
}

/// Open the course in `root`, and say what the pass over it found. A course
/// with an error is not opened.
fn open_root(app: &AppHandle, open: &State<Open>, root: &Path) -> Result<Vec<wire::Diagnostic>, String> {
    let root =
        std::fs::canonicalize(root).map_err(|error| format!("{} could not be opened: {error}", root.display()))?;
    let retention = settings::retention(app)?;
    // The course side loads the folder. With an error, nothing is studied.
    let (course, diagnostics) = Course::load(&root);
    print(&diagnostics);
    let opened = match course {
        Some(course) => {
            // The study side takes the loaded course and the learner's log.
            let home = log_home(app)?;
            let dir = home.log_dir().map_err(|error| error.to_string())?;
            let device = home.device().map_err(|error| error.to_string())?;
            let log = Log::open(&dir).map_err(|error| error.to_string())?;
            for problem in log.problems() {
                eprintln!(
                    "warning: the log's {} line {} was skipped: {}",
                    problem.file, problem.line, problem.message
                );
            }
            let writer = Writer::new(&dir, &device, "para").map_err(|error| error.to_string())?;
            let version = version_of(app, &root);
            let session = Session::open(course, &source_of(app, &root), version, log, writer, retention)
                .map_err(|error| error.to_string())?;
            settings::remember_course(app, Some(&root))?;
            Some(OpenCourse {
                session,
                modules: BTreeMap::new(),
            })
        }
        None => None,
    };
    *open.0.lock().map_err(|_| UNAVAILABLE)? = opened;
    Ok(wire::diagnostics(diagnostics))
}

/// Open one of the courses that ship with the app.
#[tauri::command]
pub fn open_example(name: String, app: AppHandle, open: State<Open>) -> Result<Vec<wire::Diagnostic>, String> {
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("Unknown example course.".into());
    }
    let root = examples_dir(&app)?.join(&name);
    if !root.join(MANIFEST).is_file() {
        return Err(format!("The {name} example is not in this build."));
    }
    open_root(&app, &open, &root)
}

/// Open the course in a folder the person chose.
#[tauri::command]
pub fn open_course(path: String, app: AppHandle, open: State<Open>) -> Result<Vec<wire::Diagnostic>, String> {
    open_root(&app, &open, Path::new(&path))
}

/// Open the course that was open last. `None` when there is none, and the
/// person has to choose one.
#[tauri::command]
pub fn reopen_course(app: AppHandle, open: State<Open>) -> Result<Option<Vec<wire::Diagnostic>>, String> {
    match settings::last_course(&app) {
        Some(root) => open_root(&app, &open, &root).map(Some),
        None => Ok(None),
    }
}

/// Close the open course, so the person can choose another.
#[tauri::command]
pub fn close_course(app: AppHandle, open: State<Open>) -> Result<(), String> {
    *open.0.lock().map_err(|_| UNAVAILABLE)? = None;
    settings::remember_course(&app, None)
}

#[tauri::command]
pub fn course_snapshot(open: State<Open>) -> Result<CourseSnapshot, String> {
    with_open(&open, |open| {
        open.session.catch_up().map_err(|e| e.to_string())?;
        open.session.snapshot(now_secs()).map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn current_step(open: State<Open>) -> Result<Option<Step>, String> {
    with_open(&open, |open| {
        // Another player may have added answers since this one last looked.
        open.session.catch_up().map_err(|e| e.to_string())?;
        open.session.current_step(now_secs()).map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn submit_answer(reply: Reply, open: State<Open>) -> Result<Outcome, String> {
    with_open(&open, |open| {
        open.session
            .submit_answer(&reply, now_secs())
            .map_err(|e| e.to_string())
    })
}

/// Record that the lesson of `topic` was shown for `duration` seconds. The
/// page calls this when the learner leaves a lesson.
#[tauri::command]
pub fn record_lesson(topic: String, duration: f64, open: State<Open>) -> Result<(), String> {
    with_open(&open, |open| {
        open.session
            .record_lesson(&topic, duration, now_secs())
            .map_err(|e| e.to_string())
    })
}

/// Build the open course, every lesson, prompt, and component, with
/// Parameter's builder, and keep the modules to serve. Returns what did not
/// build. It is async so that it runs off the main thread: the window stays
/// responsive while a large course builds.
#[tauri::command]
pub async fn course_build(open: State<'_, Open>) -> Result<Vec<wire::Diagnostic>, String> {
    with_open(&open, |open| {
        let built = build_course(open.session.course(), &Web);
        print(&built.failures);
        open.modules = built.modules;
        Ok(wire::diagnostics(built.failures))
    })
}

/// True when the app was started to check itself and then exit.
#[tauri::command]
pub fn smoke_enabled() -> bool {
    settings::self_check()
}

/// The player conformance course, which the self-check opens after the
/// examples. It is in the repository, copied there by `npm run sync`, and
/// only a development build started to check itself has it.
#[tauri::command]
pub fn smoke_conformance_course() -> Option<String> {
    let course = Path::new(env!("CARGO_MANIFEST_DIR")).join("../conformance/player/course");
    (settings::self_check() && course.is_dir()).then(|| course.to_string_lossy().into_owned())
}

/// The end of a self-check: print what the page saw and exit.
#[tauri::command]
pub fn smoke_report(passed: bool, report: String, app: AppHandle) {
    if !settings::self_check() {
        return;
    }
    println!("SMOKE {}\n{report}", if passed { "PASS" } else { "FAIL" });
    app.exit(if passed { 0 } else { 1 });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_course_path_is_escaped_for_a_url() {
        assert_eq!(encode("src/a b/Pick.tsx"), "src/a%20b/Pick.tsx");
        assert_eq!(encode("src/é/x_y-z~.mdx"), "src/%C3%A9/x_y-z~.mdx");
    }
}
