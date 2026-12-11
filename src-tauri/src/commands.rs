use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use para_study::{CourseSnapshot, Outcome, Reply, Session, Step};
use parameter_compiler::{Addresses, build_course};
use parameter_course::{Course, Diagnostic, FileKind, MANIFEST, Severity, load_course};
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

/// The names each module the app provides exports, as the page reported them.
#[derive(Default)]
pub struct AppModules(pub Mutex<BTreeMap<String, Vec<String>>>);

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

    fn app(&self, _importer: &str, module: &str) -> String {
        format!("/@app/{module}")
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

/// Where a course's progress is kept: in the app's own data folder, under
/// the course's source. A course folder is only source.
///
/// The source is the repository and folder a course comes from, so progress
/// is found wherever its checkout is, and a fork starts its own.
fn log_path(app: &AppHandle, source: &str) -> Result<PathBuf, String> {
    let mut path = settings::data_dir(app)?.join("progress").join("courses");
    if Path::new(source).is_absolute() {
        // A folder that is not a checkout: kept under its own path.
        path.push("local");
    }
    for part in source.split(['/', '\\']).filter(|part| !part.is_empty()) {
        let safe: String = part
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || "._-".contains(c) {
                    c
                } else {
                    '_'
                }
            })
            .collect();
        path.push(if safe == "." || safe == ".." {
            "_".to_string()
        } else {
            safe
        });
    }
    Ok(path.join("attempts.jsonl"))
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
            let log = log_path(app, &source_of(app, &root))?;
            let session = Session::open(course, &log, retention).map_err(|error| error.to_string())?;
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
        open.session.snapshot(now_secs()).map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn current_step(open: State<Open>) -> Result<Option<Step>, String> {
    with_open(&open, |open| {
        open.session.current_step(now_secs()).map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn submit_attempt(reply: Reply, open: State<Open>) -> Result<Outcome, String> {
    with_open(&open, |open| {
        open.session
            .submit_attempt(&reply, now_secs())
            .map_err(|e| e.to_string())
    })
}

/// Every MDX file of the open course, for the page to compile.
#[tauri::command]
pub fn course_mdx(open: State<Open>) -> Result<Vec<wire::CourseBody>, String> {
    with_open(&open, |open| {
        let sources = open.session.course().mdx_sources().map_err(|e| e.to_string())?;
        Ok(sources.into_iter().map(wire::CourseBody::from).collect())
    })
}

/// Build the open course from the MDX the page compiled, and keep the
/// modules to serve. Returns what did not build.
#[tauri::command]
pub fn course_build(compiled: Vec<wire::CompiledMdx>, open: State<Open>) -> Result<Vec<wire::Diagnostic>, String> {
    with_open(&open, |open| {
        let compiled = compiled
            .into_iter()
            .map(parameter_compiler::CompiledMdx::from)
            .collect();
        let built = build_course(open.session.course(), compiled, &Web);
        print(&built.failures);
        open.modules = built.modules;
        Ok(wire::diagnostics(built.failures))
    })
}

/// The names the page's own modules export, so that a course module can
/// import them by name.
#[tauri::command]
pub fn register_app_modules(modules: BTreeMap<String, Vec<String>>, known: State<AppModules>) -> Result<(), String> {
    *known
        .0
        .lock()
        .map_err(|_| "the app modules are not available".to_string())? = modules;
    Ok(())
}

/// True when the app was started to check itself and then exit.
#[tauri::command]
pub fn smoke_enabled() -> bool {
    settings::self_check()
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
