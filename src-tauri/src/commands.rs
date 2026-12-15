use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use para_study::{CourseSnapshot, Session};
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

/// One course of the library, in memory.
pub struct OpenCourse {
    /// The course's id in this app: from its source, so the same course has
    /// the same id from one run to the next. Its files are served under it.
    pub id: String,
    /// The course, loaded by the course side, and the learner's log replayed
    /// against it by the study side.
    pub session: Session,
    /// Built modules by course path: each lesson, prompt, snippet, and
    /// component, compiled and linked. Filled when the course is built.
    pub modules: BTreeMap<String, String>,
    /// The course's priority among the learner's, 1 to 4, from its study file.
    pub priority: u8,
}

/// A course of the library that could not be studied, and why.
pub struct Refused {
    pub root: PathBuf,
    pub title: String,
    pub diagnostics: Vec<wire::Diagnostic>,
}

/// Every course the person studies, open at once. Para works at the level of
/// the person: one queue across all of them.
#[derive(Default)]
pub struct Library {
    pub courses: Vec<OpenCourse>,
    pub refused: Vec<Refused>,
    /// A topic the learner asked to do next, by course id and topic, for as
    /// long as the app is open.
    pub pinned: Option<(String, String)>,
    /// The course and topic answered last in this run, so the next question
    /// comes from somewhere else when it can.
    pub last: Option<(String, String)>,
}

impl Library {
    pub fn course(&mut self, id: &str) -> Result<&mut OpenCourse, String> {
        self.courses
            .iter_mut()
            .find(|course| course.id == id)
            .ok_or_else(|| format!("no course `{id}` is open"))
    }
}

#[derive(Default)]
pub struct Open(pub Mutex<Library>);

const UNAVAILABLE: &str = "the library is not available";

pub(crate) fn with_library<T>(
    open: &State<Open>,
    action: impl FnOnce(&mut Library) -> Result<T, String>,
) -> Result<T, String> {
    let mut guard = open.0.lock().map_err(|_| UNAVAILABLE)?;
    action(&mut guard)
}

pub(crate) fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

/// A course's id: the first twelve hex digits of the hash of its source.
pub fn course_id(source: &str) -> String {
    parameter_log::hash(source.as_bytes()).chars().take(12).collect()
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
/// is a path on the `course` scheme under the course's id, so the page's own
/// module loader follows it, and two courses' files never share an address.
pub struct Web {
    pub id: String,
}

impl Addresses for Web {
    fn course(&self, _importer: &str, path: &str, kind: FileKind) -> String {
        match kind {
            // A script cannot import a picture. It imports a module that
            // says where the picture is.
            FileKind::Media(_) => format!("/{}/{}?module", self.id, encode(path)),
            _ => format!("/{}/{}", self.id, encode(path)),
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
pub(crate) fn log_home(app: &AppHandle) -> Result<Home, String> {
    if settings::self_check() {
        return Ok(Home::at(settings::data_dir(app)?.join("parameter")));
    }
    Home::find().map_err(|error| error.to_string())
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

/// A course of the library as the page lists it.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CourseEntry {
    /// Empty for a course that could not be opened.
    pub id: String,
    pub title: String,
    pub source: String,
    pub root: String,
    /// What the pass over the folder and the build found.
    pub diagnostics: Vec<wire::Diagnostic>,
    /// The course is studied: it opened, and nothing in it is an error.
    pub open: bool,
}

/// Load the course in `root`: a course that opens, with what the pass over it
/// found, or the reasons it does not.
fn load(app: &AppHandle, root: &Path) -> Result<Result<(OpenCourse, Vec<wire::Diagnostic>), Refused>, String> {
    let root =
        std::fs::canonicalize(root).map_err(|error| format!("{} could not be opened: {error}", root.display()))?;
    let retention = settings::retention(app)?;
    // The course side loads the folder. With an error, nothing is studied.
    let (course, diagnostics) = Course::load(&root);
    print(&diagnostics);
    let Some(course) = course else {
        let title = load_course(&root).map(|manifest| manifest.title).unwrap_or_else(|_| {
            root.file_name()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_default()
        });
        return Ok(Err(Refused {
            root,
            title,
            diagnostics: wire::diagnostics(diagnostics),
        }));
    };
    // The study side takes the loaded course and the learner's log.
    let home = log_home(app)?;
    let dir = home.log_dir().map_err(|error| error.to_string())?;
    let log = Log::open(&dir).map_err(|error| error.to_string())?;
    for problem in log.problems() {
        eprintln!(
            "warning: the log's {} line {} was skipped: {}",
            problem.file, problem.line, problem.message
        );
    }
    let writer = Writer::new(&dir, "para");
    let version = version_of(app, &root);
    let id = course_id(&course.manifest.source);
    let session = Session::open(course, version, log, writer, retention).map_err(|error| error.to_string())?;
    Ok(Ok((
        OpenCourse {
            id,
            session,
            modules: BTreeMap::new(),
            priority: para_study::DEFAULT_PRIORITY,
        },
        wire::diagnostics(diagnostics),
    )))
}

fn entry_of(course: &OpenCourse, diagnostics: Vec<wire::Diagnostic>) -> CourseEntry {
    let loaded = course.session.course();
    CourseEntry {
        id: course.id.clone(),
        title: loaded.manifest.title.clone(),
        source: loaded.manifest.source.clone(),
        root: loaded.root.to_string_lossy().into_owned(),
        open: !diagnostics.iter().any(|d| matches!(d.severity, wire::Severity::Error)),
        diagnostics,
    }
}

fn refused_entry(refused: &Refused) -> CourseEntry {
    CourseEntry {
        id: String::new(),
        title: refused.title.clone(),
        source: String::new(),
        root: refused.root.to_string_lossy().into_owned(),
        diagnostics: refused.diagnostics.clone(),
        open: false,
    }
}

/// Build one course, every lesson, prompt, and component, with Parameter's
/// builder, and keep the modules to serve. Returns what did not build.
fn build(course: &mut OpenCourse) -> Vec<wire::Diagnostic> {
    let built = build_course(course.session.course(), &Web { id: course.id.clone() });
    print(&built.failures);
    course.modules = built.modules;
    wire::diagnostics(built.failures)
}

/// Open and build every course of the library, and list them. It is async so
/// that it runs off the main thread: the window stays responsive while the
/// courses build.
#[tauri::command]
pub async fn library_open(app: AppHandle, open: State<'_, Open>) -> Result<Vec<CourseEntry>, String> {
    let mut library = Library::default();
    let mut entries = Vec::new();
    let mut seen = Vec::new();
    for root in settings::library(&app) {
        if !root.is_dir() {
            continue;
        }
        match load(&app, &root)? {
            Ok((mut course, mut diagnostics)) => {
                if seen.contains(&course.id) {
                    continue;
                }
                seen.push(course.id.clone());
                diagnostics.extend(build(&mut course));
                let entry = entry_of(&course, diagnostics);
                if entry.open {
                    library.courses.push(course);
                } else {
                    library.refused.push(Refused {
                        root: root.clone(),
                        title: entry.title.clone(),
                        diagnostics: entry.diagnostics.clone(),
                    });
                }
                entries.push(entry);
            }
            Err(refused) => {
                entries.push(refused_entry(&refused));
                library.refused.push(refused);
            }
        }
    }
    let mut guard = open.0.lock().map_err(|_| UNAVAILABLE)?;
    *guard = library;
    crate::study::apply(&app, &mut guard)?;
    Ok(entries)
}

/// Add the course in a folder to the library, and open it. A course with an
/// error is not added: its entry says why.
#[tauri::command]
pub async fn library_add(path: String, app: AppHandle, open: State<'_, Open>) -> Result<CourseEntry, String> {
    add(&app, &open, Path::new(&path))
}

/// Add one of the courses that ship with the app.
#[tauri::command]
pub async fn library_add_example(name: String, app: AppHandle, open: State<'_, Open>) -> Result<CourseEntry, String> {
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("Unknown example course.".into());
    }
    let root = examples_dir(&app)?.join(&name);
    if !root.join(MANIFEST).is_file() {
        return Err(format!("The {name} example is not in this build."));
    }
    add(&app, &open, &root)
}

fn add(app: &AppHandle, open: &State<Open>, root: &Path) -> Result<CourseEntry, String> {
    match load(app, root)? {
        Ok((mut course, mut diagnostics)) => {
            diagnostics.extend(build(&mut course));
            let entry = entry_of(&course, diagnostics);
            if !entry.open {
                return Ok(entry);
            }
            with_library(open, |library| {
                if library.courses.iter().any(|open| open.id == course.id) {
                    return Err(format!("{} is already in the library", entry.title));
                }
                library
                    .refused
                    .retain(|refused| refused.root != course.session.course().root);
                library.courses.push(course);
                save(app, library)?;
                crate::study::apply(app, library)?;
                Ok(entry)
            })
        }
        Err(refused) => Ok(refused_entry(&refused)),
    }
}

/// Take a course out of the library. Its answers stay in the log.
#[tauri::command]
pub fn library_remove(id: String, root: Option<String>, app: AppHandle, open: State<Open>) -> Result<(), String> {
    with_library(&open, |library| {
        library.courses.retain(|course| course.id != id);
        if let Some(root) = root {
            library.refused.retain(|refused| refused.root.to_string_lossy() != root);
        }
        if library.pinned.as_ref().is_some_and(|(course, _)| *course == id) {
            library.pinned = None;
        }
        save(&app, library)?;
        crate::study::apply(&app, library)
    })
}

/// Write the library's courses, open and refused, in their order.
fn save(app: &AppHandle, library: &Library) -> Result<(), String> {
    let mut roots: Vec<PathBuf> = library
        .courses
        .iter()
        .map(|course| course.session.course().root.clone())
        .collect();
    roots.extend(library.refused.iter().map(|refused| refused.root.clone()));
    settings::set_library(app, &roots)
}

/// A course's title and the label of each topic.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CourseView {
    pub id: String,
    pub source: String,
    #[serde(flatten)]
    #[ts(flatten)]
    pub snapshot: CourseSnapshot,
}

#[tauri::command]
pub fn library_snapshots(open: State<Open>) -> Result<Vec<CourseView>, String> {
    with_library(&open, |library| {
        let now = now_secs();
        library
            .courses
            .iter_mut()
            .map(|course| {
                course.session.catch_up().map_err(|e| e.to_string())?;
                Ok(CourseView {
                    id: course.id.clone(),
                    source: course.session.course().manifest.source.clone(),
                    snapshot: course.session.snapshot(now).map_err(|e| e.to_string())?,
                })
            })
            .collect()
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

    #[test]
    fn a_course_id_comes_from_its_source_and_is_short() {
        let id = course_id("github.com/someone/music");
        assert_eq!(id.len(), 12);
        assert_eq!(id, course_id("github.com/someone/music"));
        assert_ne!(id, course_id("github.com/someone/maths"));
    }

    #[test]
    fn a_built_module_imports_under_its_course() {
        let web = Web { id: "abc".into() };
        assert_eq!(web.course("x", "src/A.tsx", FileKind::Script), "/abc/src/A.tsx");
        assert_eq!(
            web.course("x", "src/a.png", FileKind::Media("image/png")),
            "/abc/src/a.png?module"
        );
    }
}
