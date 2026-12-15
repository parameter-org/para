//! Studying at the level of the person: one queue across every course in the
//! library, the plan studied by, and what the learner set aside or prefers.
//!
//! Each course's own scheduler lists what it would ask, by the rules the
//! person and their plan set for it. The queue is those lists merged: the
//! person's next question is the first question of one course, chosen so
//! that courses take turns and a topic just answered does not come straight
//! back.
//!
//! Plans are files. A course may ship them in its `plans/` folder, and the
//! learner keeps theirs in the app's `plans/` folder; both are TOML, as
//! [`para_study::Plan`] reads them. The plan studied by, and what the learner
//! chose for each course, are kept in the app's `study.toml`. Nothing here is
//! written to the log: it decides what is asked, and the log records what was
//! answered.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

use para_study::{Mode, Outcome, Plan, QueueItem, Reply, Rules, Stats, Step, Why};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use ts_rs::TS;

use crate::commands::{Library, Open, OpenCourse, now_secs, with_library};
use crate::settings;

/// What the learner chose for one course.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "kebab-case")]
pub struct CourseChoices {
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
    /// The plan studied by, by its id. None is every course on the schedule.
    #[serde(skip_serializing_if = "Option::is_none")]
    plan: Option<String>,
    /// What the learner chose for each course, by its source.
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

fn write_study(app: &AppHandle, study: &StudyFile) -> Result<(), String> {
    let path = study_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let text = toml::to_string(study).map_err(|error| error.to_string())?;
    fs::write(&path, text).map_err(|error| format!("{}: {error}", path.display()))
}

/// The learner's own plans.
pub fn my_plans_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(settings::data_dir(app)?.join("plans"))
}

/// A plan found: its id, its file, what it says, and the course it is for.
struct Found {
    id: String,
    path: Option<PathBuf>,
    plan: Result<Plan, String>,
    /// The id of the one course it is for, or none for any course it matches.
    course: Option<String>,
}

/// Every plan file in `dir`.
fn plan_files(dir: &Path) -> Vec<(String, PathBuf, Result<Plan, String>)> {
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
            Some((stem, path, plan))
        })
        .collect();
    found.sort_by(|left, right| left.0.cmp(&right.0));
    found
}

/// Every plan: each course's own, then the learner's.
fn all_plans(app: &AppHandle, library: &Library) -> Vec<Found> {
    let mut plans = Vec::new();
    for course in &library.courses {
        for (stem, path, plan) in plan_files(&course.session.course().root.join("plans")) {
            plans.push(Found {
                id: format!("course/{}/{stem}", course.id),
                path: Some(path),
                plan,
                course: Some(course.id.clone()),
            });
        }
    }
    if let Ok(dir) = my_plans_dir(app) {
        for (stem, path, plan) in plan_files(&dir) {
            // A plan that names a course is for that course alone.
            let named = plan.as_ref().ok().and_then(|plan| plan.course.clone());
            let course = match &named {
                Some(source) => match library
                    .courses
                    .iter()
                    .find(|course| course.session.course().manifest.source == *source)
                {
                    Some(course) => Some(course.id.clone()),
                    // For a course that is not in the library.
                    None => continue,
                },
                None => None,
            };
            plans.push(Found {
                id: format!("mine/{stem}"),
                path: Some(path),
                plan,
                course,
            });
        }
    }
    plans
}

/// The plan with `id`: a file's, practice of one topic of one course, or one
/// course on its own.
fn find_plan(app: &AppHandle, library: &Library, id: &str) -> Result<Found, String> {
    if let Some(course_id) = id.strip_prefix("only/") {
        let course = library
            .courses
            .iter()
            .find(|course| course.id == course_id)
            .ok_or_else(|| format!("there is no plan `{id}`"))?;
        return Ok(Found {
            id: id.to_string(),
            path: None,
            plan: Ok(Plan {
                title: course.session.course().manifest.title.clone(),
                ..Plan::default()
            }),
            course: Some(course_id.to_string()),
        });
    }
    if let Some(rest) = id.strip_prefix("topic/") {
        let (course_id, topic) = rest.split_once('/').ok_or_else(|| format!("there is no plan `{id}`"))?;
        let course = library
            .courses
            .iter()
            .find(|course| course.id == course_id)
            .ok_or_else(|| format!("there is no plan `{id}`"))?;
        let title = course
            .session
            .course()
            .topics
            .get(topic)
            .map(|topic| topic.title.clone())
            .ok_or_else(|| format!("there is no topic `{topic}`"))?;
        return Ok(Found {
            id: id.to_string(),
            path: None,
            plan: Ok(Plan {
                title: format!("Practise {title}"),
                mode: Mode::Practice,
                topics: vec![topic.to_string()],
                ..Plan::default()
            }),
            course: Some(course_id.to_string()),
        });
    }
    all_plans(app, library)
        .into_iter()
        .find(|found| found.id == id)
        .ok_or_else(|| format!("there is no plan `{id}`"))
}

/// What a plan asks of one course's scheduler, or `None` when the course is
/// not in the plan.
fn rules_for(found: &Found, course: &OpenCourse) -> Option<(Rules, Vec<String>)> {
    if found.course.as_ref().is_some_and(|id| *id != course.id) {
        return None;
    }
    let plan = found.plan.as_ref().ok()?;
    Some(plan.resolve(course.session.course()))
}

/// A plan as the page lists it.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PlanSummary {
    /// `course/<course>/<file>`, `mine/<file>`, `topic/<course>/<topic>` for
    /// practice of one topic, or `only/<course>` for one course on its own.
    pub id: String,
    pub title: String,
    pub description: String,
    /// Where it comes from: `course`, `mine`, `topic`, or `only`.
    pub origin: String,
    /// The course it is for, by its title, when it is for one.
    pub course: Option<String>,
    /// Its file, when it has one.
    pub path: Option<String>,
    pub mode: Mode,
    /// Courses, topics, and questions in play.
    pub courses: u32,
    pub topics: u32,
    pub questions: u32,
    pub until: Option<String>,
    /// Patterns that match nothing, or why the file could not be read.
    pub notes: Vec<String>,
    /// The file could not be read, so the plan cannot be used.
    pub broken: bool,
}

fn summary(library: &Library, found: &Found) -> PlanSummary {
    let origin = found.id.split('/').next().unwrap_or_default().to_string();
    let course_title = found.course.as_ref().and_then(|id| {
        library
            .courses
            .iter()
            .find(|course| course.id == *id)
            .map(|course| course.session.course().manifest.title.clone())
    });
    let path = found.path.as_ref().map(|path| path.to_string_lossy().into_owned());
    let plan = match &found.plan {
        Ok(plan) => plan,
        Err(problem) => {
            return PlanSummary {
                id: found.id.clone(),
                title: found.id.rsplit('/').next().unwrap_or(&found.id).to_string(),
                description: String::new(),
                origin,
                course: course_title,
                path,
                mode: Mode::Schedule,
                courses: 0,
                topics: 0,
                questions: 0,
                until: None,
                notes: vec![problem.clone()],
                broken: true,
            };
        }
    };
    let (mut courses, mut topics, mut questions) = (0, 0, 0);
    let mut notes = BTreeSet::new();
    let mut matched = BTreeSet::new();
    for course in &library.courses {
        let Some((rules, found_notes)) = rules_for(found, course) else {
            continue;
        };
        let loaded = course.session.course();
        let in_play: BTreeSet<&String> = match &rules.topics {
            Some(topics) => topics.iter().collect(),
            None => loaded.topics.keys().collect(),
        };
        let asked = match &rules.questions {
            Some(questions) => questions.len(),
            None => loaded
                .question_order
                .iter()
                .filter(|(topic, _)| in_play.contains(topic))
                .map(|(_, questions)| questions.len())
                .sum(),
        };
        if !in_play.is_empty() {
            courses += 1;
        }
        topics += in_play.len();
        questions += asked;
        // A pattern that matches nothing in one course may match in another.
        notes.extend(found_notes);
        for pattern in plan.topics.iter().chain(&plan.questions).chain(&plan.prefer) {
            let hit = loaded
                .topics
                .keys()
                .chain(loaded.questions.keys())
                .any(|name| para_study::matches(pattern, name));
            if hit {
                matched.insert(pattern.clone());
            }
        }
    }
    let notes = notes
        .into_iter()
        .filter(|note| !matched.iter().any(|pattern| note.starts_with(&format!("`{pattern}`"))))
        .map(|note| note.replace("of this course", "in any course"))
        .collect();
    PlanSummary {
        id: found.id.clone(),
        title: plan.title.clone(),
        description: plan.description.clone(),
        origin,
        course: course_title,
        path,
        mode: plan.mode,
        courses,
        topics: topics as u32,
        questions: questions as u32,
        until: plan.until.clone(),
        notes,
        broken: false,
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

/// Ask each course's scheduler for what the learner and their plan want, as
/// things stand now.
pub fn apply(app: &AppHandle, library: &mut Library) -> Result<(), String> {
    let study = read_study(app);
    let found = study.plan.as_deref().and_then(|id| find_plan(app, library, id).ok());
    let now = now_secs();
    let today = day_start();
    let pinned = library.pinned.clone();
    for course in &mut library.courses {
        let mut rules = match &found {
            Some(found) => match rules_for(found, course) {
                Some((rules, _)) => rules,
                // Not in the plan: nothing from this course.
                None => Rules {
                    topics: Some(BTreeSet::new()),
                    ..Rules::default()
                },
            },
            // No plan, or one whose file went away: every course, whole.
            None => Rules::default(),
        };
        if let Some(chosen) = study.courses.get(&course.session.course().manifest.source) {
            rules.prefer.extend(chosen.prefer.iter().cloned());
            rules.set_aside.extend(chosen.suspended.iter().cloned());
            rules.set_aside.extend(
                chosen
                    .skipped
                    .iter()
                    .filter(|(_, until)| **until > now)
                    .map(|(topic, _)| topic.clone()),
            );
        }
        rules.pinned = pinned
            .as_ref()
            .filter(|(id, _)| *id == course.id)
            .map(|(_, topic)| topic.clone());
        rules.day_start = today;
        course.session.set_rules(rules);
    }
    Ok(())
}

/// One place in the person's queue: a course's queue item, and its course.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PersonItem {
    pub course: String,
    pub course_title: String,
    #[serde(flatten)]
    #[ts(flatten)]
    pub item: QueueItem,
}

fn rank(why: Why) -> u8 {
    match why {
        Why::Pinned => 0,
        Why::Continuing => 1,
        Why::Due | Why::Practice => 2,
        Why::New => 3,
    }
}

/// Every course's queue, merged. Within one kind of item, courses take turns:
/// the first due review of each course, then the second of each, and so on,
/// in the library's order. Practice takes the question asked longest ago,
/// whichever course it is from. The first is the person's next question: the
/// head of one course's queue, and not the topic answered last when another
/// can come first.
pub fn person_queue(library: &Library, now: u64) -> Result<Vec<PersonItem>, String> {
    struct Keyed {
        item: PersonItem,
        rank: u8,
        turn: usize,
        course: usize,
        head: bool,
    }
    let mut all = Vec::new();
    for (index, course) in library.courses.iter().enumerate() {
        let title = course.session.course().manifest.title.clone();
        let mut turns: BTreeMap<u8, usize> = BTreeMap::new();
        for (place, item) in course
            .session
            .queue(now)
            .map_err(|e| e.to_string())?
            .into_iter()
            .enumerate()
        {
            let rank = rank(item.why);
            let turn = turns.entry(rank).or_default();
            all.push(Keyed {
                rank,
                turn: *turn,
                course: index,
                head: place == 0,
                item: PersonItem {
                    course: course.id.clone(),
                    course_title: title.clone(),
                    item,
                },
            });
            *turn += 1;
        }
    }
    all.sort_by(|left, right| {
        let asked_ago = |keyed: &Keyed| keyed.item.item.last_asked_days.unwrap_or(f32::INFINITY);
        left.rank.cmp(&right.rank).then_with(|| {
            if left.item.item.why == Why::Practice && right.item.item.why == Why::Practice {
                asked_ago(right).total_cmp(&asked_ago(left))
            } else {
                left.turn.cmp(&right.turn)
            }
            .then(left.course.cmp(&right.course))
        })
    });
    let last = library.last.as_ref();
    let is_last = |keyed: &Keyed| {
        last.is_some_and(|(course, topic)| keyed.item.course == *course && keyed.item.item.topic == *topic)
    };
    let next = all
        .iter()
        .position(|keyed| keyed.head && !is_last(keyed))
        .or_else(|| all.iter().position(|keyed| keyed.head));
    if let Some(next) = next {
        let first = all.remove(next);
        all.insert(0, first);
    }
    Ok(all.into_iter().map(|keyed| keyed.item).collect())
}

/// The next thing to show, and the course it is from.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CourseStep {
    pub course: String,
    pub course_title: String,
    #[serde(flatten)]
    #[ts(flatten)]
    pub step: Step,
}

/// Catch every course up with the log, and set its rules.
fn refresh(app: &AppHandle, library: &mut Library) -> Result<(), String> {
    for course in &mut library.courses {
        // Another player may have added answers since this one last looked.
        course.session.catch_up().map_err(|e| e.to_string())?;
    }
    apply(app, library)
}

#[tauri::command]
pub fn current_step(app: AppHandle, open: State<Open>) -> Result<Option<CourseStep>, String> {
    with_library(&open, |library| {
        refresh(&app, library)?;
        let now = now_secs();
        let Some(next) = person_queue(library, now)?.into_iter().next() else {
            return Ok(None);
        };
        let course = library.course(&next.course)?;
        let step = course.session.current_step(now).map_err(|e| e.to_string())?;
        Ok(step.map(|step| CourseStep {
            course: next.course,
            course_title: next.course_title,
            step,
        }))
    })
}

#[tauri::command]
pub fn submit_answer(course: String, reply: Reply, app: AppHandle, open: State<Open>) -> Result<Outcome, String> {
    with_library(&open, |library| {
        apply(&app, library)?;
        let open_course = library.course(&course)?;
        let outcome = open_course
            .session
            .submit_answer(&reply, now_secs())
            .map_err(|e| e.to_string())?;
        if outcome.logged {
            let topic = open_course.session.topic_of(&reply.question_id).map(str::to_string);
            if let Some(topic) = topic {
                // A pinned topic is done with once it has been answered.
                if library.pinned.as_ref() == Some(&(course.clone(), topic.clone())) {
                    library.pinned = None;
                }
                library.last = Some((course, topic));
            }
            apply(&app, library)?;
        }
        Ok(outcome)
    })
}

/// Record that the lesson of `topic` was shown for `duration` seconds. The
/// page calls this when the learner leaves a lesson.
#[tauri::command]
pub fn record_lesson(course: String, topic: String, duration: f64, open: State<Open>) -> Result<(), String> {
    with_library(&open, |library| {
        library
            .course(&course)?
            .session
            .record_lesson(&topic, duration, now_secs())
            .map_err(|e| e.to_string())
    })
}

/// A topic left out of the queue, and why.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SetAside {
    pub course: String,
    pub course_title: String,
    pub topic: String,
    pub title: String,
    /// `suspended`, or `skipped` until `until`, in Unix seconds.
    pub why: String,
    #[ts(type = "number | null")]
    pub until: Option<u64>,
}

/// A topic of a course.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CourseTopic {
    pub course: String,
    pub topic: String,
}

/// The queue as the page shows it.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct QueueView {
    /// The plan studied by. None is every course on the schedule.
    pub plan: Option<PlanSummary>,
    pub items: Vec<PersonItem>,
    pub set_aside: Vec<SetAside>,
    pub prefer: Vec<CourseTopic>,
    pub pinned: Option<CourseTopic>,
    /// Topics started today, across courses.
    pub started_today: u32,
    pub new_per_day: Option<u32>,
}

#[tauri::command]
pub fn queue_view(app: AppHandle, open: State<Open>) -> Result<QueueView, String> {
    with_library(&open, |library| {
        refresh(&app, library)?;
        let study = read_study(&app);
        let now = now_secs();
        let today = day_start();
        let mut set_aside = Vec::new();
        let mut prefer = Vec::new();
        for course in &library.courses {
            let loaded = course.session.course();
            let Some(chosen) = study.courses.get(&loaded.manifest.source) else {
                continue;
            };
            let entry = |topic: &str, why: &str, until: Option<u64>| SetAside {
                course: course.id.clone(),
                course_title: loaded.manifest.title.clone(),
                topic: topic.to_string(),
                title: loaded
                    .topics
                    .get(topic)
                    .map(|topic| topic.title.clone())
                    .unwrap_or_else(|| topic.to_string()),
                why: why.to_string(),
                until,
            };
            set_aside.extend(chosen.suspended.iter().map(|topic| entry(topic, "suspended", None)));
            set_aside.extend(
                chosen
                    .skipped
                    .iter()
                    .filter(|(_, until)| **until > now)
                    .map(|(topic, until)| entry(topic, "skipped", Some(*until))),
            );
            prefer.extend(chosen.prefer.iter().map(|topic| CourseTopic {
                course: course.id.clone(),
                topic: topic.clone(),
            }));
        }
        let found = study.plan.as_deref().and_then(|id| find_plan(&app, library, id).ok());
        let new_per_day = found
            .as_ref()
            .and_then(|found| found.plan.as_ref().ok())
            .and_then(|plan| plan.new_per_day);
        Ok(QueueView {
            plan: found.as_ref().map(|found| summary(library, found)),
            items: person_queue(library, now)?,
            set_aside,
            prefer,
            pinned: library
                .pinned
                .clone()
                .map(|(course, topic)| CourseTopic { course, topic }),
            started_today: library
                .courses
                .iter()
                .map(|course| course.session.started_since(today))
                .sum(),
            new_per_day,
        })
    })
}

#[tauri::command]
pub fn plan_list(app: AppHandle, open: State<Open>) -> Result<Vec<PlanSummary>, String> {
    with_library(&open, |library| {
        Ok(all_plans(&app, library)
            .iter()
            .map(|found| summary(library, found))
            .collect())
    })
}

/// Study by the plan with `id`, or by every course when it is null.
#[tauri::command]
pub fn use_plan(id: Option<String>, app: AppHandle, open: State<Open>) -> Result<(), String> {
    with_library(&open, |library| {
        if let Some(id) = &id {
            find_plan(&app, library, id)?.plan?;
        }
        let mut study = read_study(&app);
        study.plan = id;
        write_study(&app, &study)?;
        library.pinned = None;
        apply(&app, library)
    })
}

/// Change where a topic of a course stands in the queue: `pin` it next or
/// `unpin` it, `skip` it until tomorrow or `unskip` it, `suspend` or
/// `unsuspend` it, `prefer` or `unprefer` it.
#[tauri::command]
pub fn topic_action(
    course: String,
    topic: String,
    action: String,
    app: AppHandle,
    open: State<Open>,
) -> Result<(), String> {
    with_library(&open, |library| {
        let open_course = library.course(&course)?;
        if !open_course.session.course().topics.contains_key(&topic) {
            return Err(format!("there is no topic `{topic}`"));
        }
        let source = open_course.session.course().manifest.source.clone();
        let mut study = read_study(&app);
        let chosen = study.courses.entry(source.clone()).or_default();
        let this = (course.clone(), topic.clone());
        match action.as_str() {
            "pin" => library.pinned = Some(this.clone()),
            "unpin" => library.pinned = None,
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
        if matches!(action.as_str(), "skip" | "suspend") && library.pinned.as_ref() == Some(&this) {
            library.pinned = None;
        }
        // Skips that have run out are dropped when the file is written.
        let now = now_secs();
        chosen.skipped.retain(|_, until| *until > now);
        if *chosen == CourseChoices::default() {
            study.courses.remove(&source);
        }
        write_study(&app, &study)?;
        apply(&app, library)
    })
}

/// A new plan, as the page writes it.
#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PlanDraft {
    pub title: String,
    pub description: String,
    /// The course it is for, by id, or none for every course.
    pub course: Option<String>,
    pub mode: Mode,
    /// Topics of that course. Empty is every topic.
    pub topics: Vec<String>,
    pub prefer: Vec<String>,
    pub new_per_day: Option<u32>,
    /// `YYYY-MM-DD`.
    pub until: Option<String>,
}

/// Write a new plan of the learner's, and study by it. Returns its id.
#[tauri::command]
pub fn save_plan(draft: PlanDraft, app: AppHandle, open: State<Open>) -> Result<String, String> {
    with_library(&open, |library| {
        let course = match &draft.course {
            Some(id) => Some(library.course(id)?.session.course().manifest.source.clone()),
            None => None,
        };
        let plan = Plan {
            title: draft.title.trim().to_string(),
            description: draft.description.trim().to_string(),
            course,
            mode: draft.mode,
            topics: draft.topics,
            prefer: draft.prefer,
            new_per_day: draft.new_per_day,
            until: draft.until.filter(|until| !until.is_empty()),
            ..Plan::default()
        };
        // The file is read back exactly as any plan is.
        Plan::parse(&plan.to_toml()).map_err(|error| error.message)?;
        let dir = my_plans_dir(&app)?;
        fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
        let slug = plan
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
        let mut study = read_study(&app);
        study.plan = Some(id.clone());
        write_study(&app, &study)?;
        apply(&app, library)?;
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

/// One course's numbers.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CourseStats {
    pub id: String,
    pub title: String,
    pub stats: Stats,
}

#[tauri::command]
pub fn study_stats(days: u32, open: State<Open>) -> Result<Vec<CourseStats>, String> {
    with_library(&open, |library| {
        let (now, today) = (now_secs(), day_start());
        library
            .courses
            .iter_mut()
            .map(|course| {
                course.session.catch_up().map_err(|e| e.to_string())?;
                Ok(CourseStats {
                    id: course.id.clone(),
                    title: course.session.course().manifest.title.clone(),
                    stats: course
                        .session
                        .stats(now, today, days.clamp(1, 366))
                        .map_err(|e| e.to_string())?,
                })
            })
            .collect()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_choices_file_reads_back_what_was_written() {
        let mut study = StudyFile {
            plan: Some("course/abc/midterm".into()),
            ..StudyFile::default()
        };
        study.courses.insert(
            "example.com/sums".into(),
            CourseChoices {
                suspended: ["early".into()].into(),
                skipped: [("late".into(), 1_700_000_000)].into(),
                prefer: ["late".into()].into(),
            },
        );
        let text = toml::to_string(&study).unwrap();
        let back: StudyFile = toml::from_str(&text).unwrap();
        assert_eq!(back.plan, study.plan);
        assert_eq!(back.courses, study.courses);
    }

    /// A course of three independent topics, each with one typed question.
    fn course(root: &Path, source: &str, topics: &[&str]) -> OpenCourse {
        let _ = fs::remove_dir_all(root);
        fs::create_dir_all(root.join("src")).unwrap();
        fs::write(
            root.join("parameter.toml"),
            format!("source = \"{source}\"\ntitle = \"{source}\"\nparameter = \"0.1\"\n"),
        )
        .unwrap();
        for (index, topic) in topics.iter().enumerate() {
            let dir = root.join(format!("src/{:02}-{topic}", index + 1));
            fs::create_dir_all(dir.join("01-q")).unwrap();
            fs::write(
                dir.join("topic.mdx"),
                format!("+++\ntitle = \"{topic}\"\n+++\n\nAbout {topic}.\n"),
            )
            .unwrap();
            fs::write(
                dir.join("01-q/question.mdx"),
                "import { Input } from \"parameter\"\n\nSay yes.\n\n<Input answer=\"yes\" />\n",
            )
            .unwrap();
        }
        let (loaded, problems) = parameter_course::Course::load(root);
        let loaded = loaded.unwrap_or_else(|| panic!("{problems:?}"));
        let log_dir = root.join(".log");
        let session = para_study::Session::open(
            loaded,
            None,
            parameter_log::Log::open(&log_dir).unwrap(),
            parameter_log::Writer::new(&log_dir, "test"),
            0.9,
        )
        .unwrap();
        OpenCourse {
            id: crate::commands::course_id(source),
            session,
            modules: BTreeMap::new(),
        }
    }

    #[test]
    fn the_person_queue_takes_turns_between_courses_and_moves_on_from_the_last_topic() {
        let base = std::env::temp_dir().join(format!("para-person-{}", std::process::id()));
        let maths = course(&base.join("maths"), "example.com/maths", &["add", "take", "times"]);
        let music = course(&base.join("music"), "example.com/music", &["pitch", "octave"]);
        let (maths_id, music_id) = (maths.id.clone(), music.id.clone());
        let mut library = Library {
            courses: vec![maths, music],
            ..Library::default()
        };
        let order = |library: &Library| -> Vec<(String, String)> {
            person_queue(library, 1_000)
                .unwrap()
                .into_iter()
                .map(|item| (item.course, item.item.topic))
                .collect()
        };
        // New topics from each course in turn, in the library's order.
        assert_eq!(
            order(&library),
            vec![
                (maths_id.clone(), "add".to_string()),
                (music_id.clone(), "pitch".to_string()),
                (maths_id.clone(), "take".to_string()),
                (music_id.clone(), "octave".to_string()),
                (maths_id.clone(), "times".to_string()),
            ]
        );
        // The topic answered last does not come first when another course can.
        library.last = Some((maths_id.clone(), "add".to_string()));
        assert_eq!(order(&library)[0], (music_id.clone(), "pitch".to_string()));
        // A course left out of a plan adds nothing.
        library.courses[1].session.set_rules(Rules {
            topics: Some(BTreeSet::new()),
            ..Rules::default()
        });
        assert!(order(&library).iter().all(|(course, _)| *course == maths_id));
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn a_day_starts_at_four_in_the_morning_and_before_now() {
        let start = day_start();
        let now = now_secs();
        assert!(start <= now && now - start < 86_400, "{start} {now}");
    }
}
