//! What the app keeps for the person, outside any course.
//!
//! `config.toml` in the app's config folder is theirs to edit. It holds the
//! retention target. `state.toml` in the app's data folder is the app's own:
//! the course that was open last.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

const DEFAULT_RETENTION: f32 = 0.9;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Config {
    retention: Option<f64>,
}

/// The person's retention target: the chance of recall at which a topic
/// comes due. A missing file leaves the default, 0.9. A file that names an
/// unknown key, or sets a target outside 0.5 through 0.99, is an error.
pub fn retention(app: &AppHandle) -> Result<f32, String> {
    let dir = app.path().app_config_dir().map_err(|error| error.to_string())?;
    read_retention(&dir.join("config.toml"))
}

fn read_retention(path: &Path) -> Result<f32, String> {
    if !path.is_file() {
        return Ok(DEFAULT_RETENTION);
    }
    let text = fs::read_to_string(path).map_err(|error| error.to_string())?;
    let config: Config =
        toml::from_str(&text).map_err(|error| format!("{} is not a settings file: {error}", path.display()))?;
    match config.retention {
        None => Ok(DEFAULT_RETENTION),
        Some(value) if (0.5..=0.99).contains(&value) => Ok(value as f32),
        Some(_) => Err(format!("retention in {} must be from 0.5 through 0.99", path.display())),
    }
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?
        .join("config.toml"))
}

/// Set the person's retention target in `config.toml`, the only key it holds.
pub fn write_retention(app: &AppHandle, value: f32) -> Result<(), String> {
    if !(0.5..=0.99).contains(&value) {
        return Err("a retention target is from 0.5 through 0.99".into());
    }
    let path = config_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    // Two places, as the file is written by hand too.
    fs::write(&path, format!("retention = {:.2}\n", value)).map_err(|error| format!("{}: {error}", path.display()))
}

/// What the Settings page shows of the app's own.
#[derive(Debug, Clone, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct AppSettings {
    pub retention: f32,
    /// Why the settings file could not be read, when it could not.
    pub problem: Option<String>,
    pub config_file: String,
    pub log_dir: String,
    pub study_dir: String,
}

#[tauri::command]
pub fn app_settings(app: AppHandle) -> Result<AppSettings, String> {
    let (retention, problem) = match retention(&app) {
        Ok(value) => (value, None),
        Err(problem) => (DEFAULT_RETENTION, Some(problem)),
    };
    let log = crate::commands::log_home(&app)?
        .log_dir()
        .map_err(|error| error.to_string())?;
    let study = log
        .parent()
        .map_or_else(|| log.clone(), Path::to_path_buf)
        .join("study");
    Ok(AppSettings {
        retention,
        problem,
        config_file: config_path(&app)?.display().to_string(),
        log_dir: log.display().to_string(),
        study_dir: study.display().to_string(),
    })
}

/// Set the retention target. The courses are opened again to use it.
#[tauri::command]
pub fn set_retention(value: f32, app: AppHandle) -> Result<(), String> {
    write_retention(&app, value)
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct State {
    /// The folders of the courses the person studies, in their order.
    courses: Vec<PathBuf>,
    /// The course that was open last, from before Para studied several at
    /// once. Read once, as the first course of the library.
    #[serde(skip_serializing)]
    course: Option<PathBuf>,
}

/// True when the app was started to check itself and then exit. Only a
/// development build can be.
pub fn self_check() -> bool {
    cfg!(debug_assertions) && std::env::var_os("PARA_SMOKE").is_some()
}

/// Where the app keeps what it writes: progress, and the course that was
/// open last. A self-check gets a folder of its own, so that what it answers
/// is not the learner's progress.
pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if self_check() {
        return Ok(std::env::temp_dir().join(format!("parameter-smoke-{}", std::process::id())));
    }
    app.path().app_data_dir().map_err(|error| error.to_string())
}

fn state_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("state.toml"))
}

/// The courses the person studies, by folder, in their order.
pub fn library(app: &AppHandle) -> Vec<PathBuf> {
    let Some(text) = state_path(app).ok().and_then(|path| fs::read_to_string(path).ok()) else {
        return Vec::new();
    };
    let state: State = toml::from_str(&text).unwrap_or_default();
    let mut courses = state.courses;
    if courses.is_empty()
        && let Some(course) = state.course
    {
        courses.push(course);
    }
    courses
}

pub fn set_library(app: &AppHandle, courses: &[PathBuf]) -> Result<(), String> {
    let path = state_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let state = State {
        courses: courses.to_vec(),
        course: None,
    };
    let text = toml::to_string(&state).map_err(|error| error.to_string())?;
    fs::write(path, text).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_file_sets_the_target_and_a_bad_file_is_refused() {
        let dir = std::env::temp_dir().join(format!("parameter-config-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("config.toml");
        assert_eq!(read_retention(&path), Ok(0.9));
        fs::write(&path, "retention = 0.8\n").unwrap();
        assert_eq!(read_retention(&path), Ok(0.8));
        fs::write(&path, "").unwrap();
        assert_eq!(read_retention(&path), Ok(0.9));
        fs::write(&path, "retention = 0.2\n").unwrap();
        assert!(read_retention(&path).is_err());
        fs::write(&path, "retention = 0.9\nkept = true\n").unwrap();
        assert!(read_retention(&path).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
