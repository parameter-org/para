//! What the learner asks of the scheduler: the plan they study by, the
//! topics they set aside or prefer, and the topic they want next.
//!
//! Plans are files. A course may ship them in its own `plans/` folder, and
//! the learner keeps theirs in the app's `plans/` folder; both are TOML, as
//! [`para_study::Plan`] reads them. What the learner chose for a course is
//! kept in the app's `study.toml`, by the course's source. Nothing here is
//! written to the log: it decides what is asked, and the log records what was
//! answered.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

use para_study::{Mode, Plan, QueueItem, Rules, Stats};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use ts_rs::TS;

use crate::commands::{Open, OpenCourse, now_secs, with_open};
use crate::settings;

/// What the learner chose for one course.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "kebab-case")]
pub struct CourseChoices {
    /// The plan studied by, by its id. None is the whole course on the
    /// schedule.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub plan: Option<String>,
    /// Topics left out until the learner brings them back.
    #[serde(skip_serializing_if = "BTreeSet::is_empty")]
    pub suspended: BTreeSet<String>,
    /// Topics left out until a time, in Unix seconds.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub skipped: BTreeMap<String, u64>,
    /// Topics the learner wants first.
    #[serde(skip_serializing_if = "BTreeSet::is_empty")]
    pub prefer: BTreeSet<String>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct StudyFile {
    courses: BTreeMap<String, CourseChoices>,
}

fn study_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(settings::data_dir(app)?.join("study.toml"))
}

fn read_study(app: &AppHandle) -> StudyFile {
    study_path(app)
        .ok()
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|text| toml::from_str(&text).ok())
        .unwrap_or_default()
}

/// The choices for the course with `source`.
pub fn choices(app: &AppHandle, source: &str) -> CourseChoices {
    read_study(app).courses.remove(source).unwrap_or_default()
}

fn save_choices(app: &AppHandle, source: &str, choices: &CourseChoices) -> Result<(), String> {
    let mut study = read_study(app);
    if *choices == CourseChoices::default() {
        study.courses.remove(source);
    } else {
        study.courses.insert(source.to_string(), choices.clone());
    }
    let path = study_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let text = toml::to_string(&study).map_err(|error| error.to_string())?;
    fs::write(&path, text).map_err(|error| format!("{}: {error}", path.display()))
}

/// The learner's own plans.
pub fn my_plans_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(settings::data_dir(app)?.join("plans"))
}

/// A plan as the page lists it.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PlanSummary {
    /// `course/<file>`, `mine/<file>`, or `topic/<topic>` for practice of
    /// one topic.
    pub id: String,
    pub title: String,
    pub description: String,
    /// Where it comes from: `course`, `mine`, or `topic`.
    pub origin: String,
    /// Its file, when it has one.
    pub path: Option<String>,
    pub mode: Mode,
    /// Topics and questions in play in this course.
    pub topics: u32,
    pub questions: u32,
    pub until: Option<String>,
    /// Patterns that match nothing, or why the file could not be read.
    pub notes: Vec<String>,
    /// The file could not be read, so the plan cannot be used.
    pub broken: bool,
}

/// Every plan file in `dir`, by its id.
fn plans_in(dir: &Path, origin: &str) -> Vec<(String, PathBuf, Result<Plan, String>)> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut found: Vec<_> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|extension| extension == "toml"))
        .filter_map(|path| {
            let stem = path.file_stem()?.to_str()?.to_string();
            let plan = fs::read_to_string(&path)
                .map_err(|error| error.to_string())
                .and_then(|text| Plan::parse(&text).map_err(|error| error.message));
            Some((format!("{origin}/{stem}"), path, plan))
        })
        .collect();
    found.sort_by(|left, right| left.0.cmp(&right.0));
    found
}

/// Every plan for the open course: the course's own, then the learner's that
/// name this course or no course.
fn all_plans(app: &AppHandle, open: &OpenCourse) -> Vec<(String, Option<PathBuf>, Result<Plan, String>)> {
    let course = open.session.course();
    let mut plans: Vec<_> = plans_in(&course.root.join("plans"), "course")
        .into_iter()
        .map(|(id, path, plan)| (id, Some(path), plan))
        .collect();
    if let Ok(dir) = my_plans_dir(app) {
        for (id, path, plan) in plans_in(&dir, "mine") {
            let for_us = plan.as_ref().map_or(true, |plan| {
                plan.course
                    .as_ref()
                    .is_none_or(|source| *source == course.manifest.source)
            });
            if for_us {
                plans.push((id, Some(path), plan));
            }
        }
    }
    plans
}

/// The plan with `id`: a file's, or practice of one topic.
fn find_plan(app: &AppHandle, open: &OpenCourse, id: &str) -> Result<Plan, String> {
    if let Some(topic) = id.strip_prefix("topic/") {
        let title = open
            .session
            .course()
            .topics
            .get(topic)
            .map(|topic| topic.title.clone())
            .ok_or_else(|| format!("there is no topic `{topic}`"))?;
        return Ok(Plan {
            title: format!("Practise {title}"),
            mode: Mode::Practice,
            topics: vec![topic.to_string()],
            ..Plan::default()
        });
    }
    all_plans(app, open)
        .into_iter()
        .find(|(found, _, _)| found == id)
        .ok_or_else(|| format!("there is no plan `{id}`"))?
        .2
}

fn summary(open: &OpenCourse, id: &str, path: Option<&Path>, plan: &Result<Plan, String>) -> PlanSummary {
    let origin = id.split('/').next().unwrap_or_default().to_string();
    let path = path.map(|path| path.to_string_lossy().into_owned());
    match plan {
        Ok(plan) => {
            let course = open.session.course();
            let (rules, notes) = plan.resolve(course);
            let topics: BTreeSet<&String> = match &rules.topics {
                Some(topics) => topics.iter().collect(),
                None => course.topics.keys().collect(),
            };
            let questions = match &rules.questions {
                Some(questions) => questions.len(),
                None => course
                    .question_order
                    .iter()
                    .filter(|(topic, _)| topics.contains(topic))
                    .map(|(_, questions)| questions.len())
                    .sum(),
            };
            PlanSummary {
                id: id.to_string(),
                title: plan.title.clone(),
                description: plan.description.clone(),
                origin,
                path,
                mode: plan.mode,
                topics: topics.len() as u32,
                questions: questions as u32,
                until: plan.until.clone(),
                notes,
                broken: false,
            }
        }
        Err(problem) => PlanSummary {
            id: id.to_string(),
            title: id.rsplit('/').next().unwrap_or(id).to_string(),
            description: String::new(),
            origin,
            path,
            mode: Mode::Schedule,
            topics: 0,
            questions: 0,
            until: None,
            notes: vec![problem.clone()],
            broken: true,
        },
    }
}

/// When the learner's day began: 4 a.m. local time, as in Anki, so a late
/// night counts as the day before.
pub fn day_start() -> u64 {
    let now = jiff::ZonedDateTime::now();
    let Ok(midnight) = now.start_of_day() else {
        return now_secs().saturating_sub(86_400);
    };
    let Ok(four) = midnight.checked_add(jiff::Span::new().hours(4)) else {
        return midnight.timestamp().as_second().max(0) as u64;
    };
    let start = if now < four {
        four.checked_sub(jiff::Span::new().days(1)).unwrap_or(four)
    } else {
        four
    };
    start.timestamp().as_second().max(0) as u64
}

/// Ask the session's scheduler for what the learner and their plan want, as
/// things stand now.
pub fn apply(app: &AppHandle, open: &mut OpenCourse) -> Result<(), String> {
    let source = open.session.course().manifest.source.clone();
    let chosen = choices(app, &source);
    let now = now_secs();
    let mut rules = match chosen.plan.as_deref().map(|id| find_plan(app, open, id)) {
        Some(Ok(plan)) => plan.resolve(open.session.course()).0,
        // A plan whose file went away, or no plan: the whole course.
        _ => Rules::default(),
    };
    rules.prefer.extend(chosen.prefer.iter().cloned());
    rules.set_aside.extend(chosen.suspended.iter().cloned());
    rules.set_aside.extend(
        chosen
            .skipped
            .iter()
            .filter(|(_, until)| **until > now)
            .map(|(topic, _)| topic.clone()),
    );
    rules.pinned = open.pinned.clone();
    rules.day_start = day_start();
    open.session.set_rules(rules);
    Ok(())
}

/// A topic left out of the queue, and why.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SetAside {
    pub topic: String,
    pub title: String,
    /// `suspended`, or `skipped` until `until`, in Unix seconds.
    pub why: String,
    #[ts(type = "number | null")]
    pub until: Option<u64>,
}

/// The queue as the page shows it.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct QueueView {
    /// The plan studied by. None is the whole course on the schedule.
    pub plan: Option<PlanSummary>,
    pub items: Vec<QueueItem>,
    pub set_aside: Vec<SetAside>,
    pub prefer: Vec<String>,
    pub pinned: Option<String>,
    pub started_today: u32,
    pub new_per_day: Option<u32>,
}

#[tauri::command]
pub fn queue_view(app: AppHandle, open: State<Open>) -> Result<QueueView, String> {
    with_open(&open, |open| {
        open.session.catch_up().map_err(|e| e.to_string())?;
        apply(&app, open)?;
        let source = open.session.course().manifest.source.clone();
        let chosen = choices(&app, &source);
        let now = now_secs();
        let title = |topic: &str| {
            open.session
                .course()
                .topics
                .get(topic)
                .map(|topic| topic.title.clone())
                .unwrap_or_else(|| topic.to_string())
        };
        let mut set_aside: Vec<SetAside> = chosen
            .suspended
            .iter()
            .map(|topic| SetAside {
                topic: topic.clone(),
                title: title(topic),
                why: "suspended".into(),
                until: None,
            })
            .collect();
        set_aside.extend(
            chosen
                .skipped
                .iter()
                .filter(|(_, until)| **until > now)
                .map(|(topic, until)| SetAside {
                    topic: topic.clone(),
                    title: title(topic),
                    why: "skipped".into(),
                    until: Some(*until),
                }),
        );
        let plan = match &chosen.plan {
            Some(id) => {
                let found = find_plan(&app, open, id);
                let path = all_plans(&app, open)
                    .into_iter()
                    .find(|(found, _, _)| found == id)
                    .and_then(|(_, path, _)| path);
                Some(summary(open, id, path.as_deref(), &found))
            }
            None => None,
        };
        let rules = open.session.rules().clone();
        Ok(QueueView {
            plan,
            items: open.session.queue(now).map_err(|e| e.to_string())?,
            set_aside,
            prefer: chosen.prefer.into_iter().collect(),
            pinned: open.pinned.clone(),
            started_today: open.session.started_since(rules.day_start),
            new_per_day: rules.new_per_day,
        })
    })
}

#[tauri::command]
pub fn plan_list(app: AppHandle, open: State<Open>) -> Result<Vec<PlanSummary>, String> {
    with_open(&open, |open| {
        Ok(all_plans(&app, open)
            .iter()
            .map(|(id, path, plan)| summary(open, id, path.as_deref(), plan))
            .collect())
    })
}

/// Study by the plan with `id`, or by the whole course when it is null.
#[tauri::command]
pub fn use_plan(id: Option<String>, app: AppHandle, open: State<Open>) -> Result<(), String> {
    with_open(&open, |open| {
        if let Some(id) = &id {
            find_plan(&app, open, id)?;
        }
        let source = open.session.course().manifest.source.clone();
        let mut chosen = choices(&app, &source);
        chosen.plan = id;
        save_choices(&app, &source, &chosen)?;
        open.pinned = None;
        apply(&app, open)
    })
}

/// Change where a topic stands in the queue: `pin` it next or `unpin` it,
/// `skip` it until tomorrow or `unskip` it, `suspend` or `unsuspend` it,
/// `prefer` or `unprefer` it.
#[tauri::command]
pub fn topic_action(topic: String, action: String, app: AppHandle, open: State<Open>) -> Result<(), String> {
    with_open(&open, |open| {
        if !open.session.course().topics.contains_key(&topic) {
            return Err(format!("there is no topic `{topic}`"));
        }
        let source = open.session.course().manifest.source.clone();
        let mut chosen = choices(&app, &source);
        match action.as_str() {
            "pin" => open.pinned = Some(topic.clone()),
            "unpin" => open.pinned = None,
            "skip" => {
                // Until the start of the learner's next day.
                chosen.skipped.insert(topic.clone(), day_start() + 86_400);
            }
            "unskip" => {
                chosen.skipped.remove(&topic);
            }
            "suspend" => {
                chosen.suspended.insert(topic.clone());
            }
            "unsuspend" => {
                chosen.suspended.remove(&topic);
            }
            "prefer" => {
                chosen.prefer.insert(topic.clone());
            }
            "unprefer" => {
                chosen.prefer.remove(&topic);
            }
            other => return Err(format!("unknown action `{other}`")),
        }
        if matches!(action.as_str(), "skip" | "suspend") && open.pinned.as_deref() == Some(topic.as_str()) {
            open.pinned = None;
        }
        // Skips that have run out are dropped when the file is written.
        let now = now_secs();
        chosen.skipped.retain(|_, until| *until > now);
        save_choices(&app, &source, &chosen)?;
        apply(&app, open)
    })
}

/// A new plan, as the page writes it.
#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PlanDraft {
    pub title: String,
    pub description: String,
    pub mode: Mode,
    pub topics: Vec<String>,
    pub prefer: Vec<String>,
    pub new_per_day: Option<u32>,
    /// `YYYY-MM-DD`.
    pub until: Option<String>,
}

/// Write a new plan of the learner's for the open course, and study by it.
/// Returns its id.
#[tauri::command]
pub fn save_plan(draft: PlanDraft, app: AppHandle, open: State<Open>) -> Result<String, String> {
    with_open(&open, |open| {
        let mut plan = Plan {
            title: draft.title.trim().to_string(),
            description: draft.description.trim().to_string(),
            mode: draft.mode,
            topics: draft.topics,
            prefer: draft.prefer,
            new_per_day: draft.new_per_day,
            until: draft.until.filter(|until| !until.is_empty()),
            ..Plan::default()
        };
        if plan.title.trim().is_empty() {
            return Err("a plan needs a title".into());
        }
        plan.course = Some(open.session.course().manifest.source.clone());
        // The file is read back exactly as any plan is.
        Plan::parse(&plan.to_toml()).map_err(|error| error.message)?;
        let dir = my_plans_dir(&app)?;
        fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
        let slug: String = plan
            .title
            .to_lowercase()
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect::<String>()
            .split('-')
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join("-");
        let slug = if slug.is_empty() { "plan".to_string() } else { slug };
        let mut stem = slug.clone();
        let mut n = 2;
        while dir.join(format!("{stem}.toml")).exists() {
            stem = format!("{slug}-{n}");
            n += 1;
        }
        let header = "# A study plan for Para. Edit it as you like: Para reads it again each time.\n";
        fs::write(dir.join(format!("{stem}.toml")), format!("{header}{}", plan.to_toml()))
            .map_err(|error| error.to_string())?;
        let id = format!("mine/{stem}");
        let source = open.session.course().manifest.source.clone();
        let mut chosen = choices(&app, &source);
        chosen.plan = Some(id.clone());
        save_choices(&app, &source, &chosen)?;
        apply(&app, open)?;
        Ok(id)
    })
}

/// The folder the learner's plans are in, created if it is not there, for
/// the page to show.
#[tauri::command]
pub fn plans_folder(app: AppHandle) -> Result<String, String> {
    let dir = my_plans_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn study_stats(days: u32, open: State<Open>) -> Result<Stats, String> {
    with_open(&open, |open| {
        open.session.catch_up().map_err(|e| e.to_string())?;
        open.session
            .stats(now_secs(), day_start(), days.clamp(1, 366))
            .map_err(|e| e.to_string())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_choices_file_reads_back_what_was_written() {
        let mut study = StudyFile::default();
        study.courses.insert(
            "example.com/sums".into(),
            CourseChoices {
                plan: Some("course/midterm".into()),
                suspended: ["early".into()].into(),
                skipped: [("late".into(), 1_700_000_000)].into(),
                prefer: ["late".into()].into(),
            },
        );
        let text = toml::to_string(&study).unwrap();
        let back: StudyFile = toml::from_str(&text).unwrap();
        assert_eq!(back.courses, study.courses);
    }

    #[test]
    fn a_day_starts_at_four_in_the_morning_and_before_now() {
        let start = day_start();
        let now = now_secs();
        assert!(start <= now && now - start < 86_400, "{start} {now}");
    }
}
