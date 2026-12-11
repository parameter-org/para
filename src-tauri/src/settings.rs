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

#[derive(Debug, Default, Serialize, Deserialize)]
struct State {
    /// The folder of the course that was open last.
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

/// The course that was open last, when its folder is still there.
pub fn last_course(app: &AppHandle) -> Option<PathBuf> {
    let text = fs::read_to_string(state_path(app).ok()?).ok()?;
    let state: State = toml::from_str(&text).ok()?;
    state.course.filter(|course| course.is_dir())
}

pub fn remember_course(app: &AppHandle, course: Option<&Path>) -> Result<(), String> {
    let path = state_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let state = State {
        course: course.map(Path::to_path_buf),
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
