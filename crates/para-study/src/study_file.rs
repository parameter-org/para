//! The study file: what a learner wants of one course, in one TOML file.
//!
//! It sits beside the log, in `study/`, at the course's source with `.toml`
//! after it, so every player on the computer reads the same one and a sync
//! tool keeps it with the log. It is the learner's, edited in place:
//!
//! ```toml
//! source = "github.com/parameter-org/courses/probability"
//! priority = 2
//! new-per-day = 2
//! order = ["addition", "independence"]
//!
//! [topics]
//! bayes = "later"
//! addition = { priority = 1 }
//! counting = { priority = 2, note = "Ask about the handshake one." }
//!
//! [[milestone]]
//! title = "Midterm"
//! topics = ["outcomes", "complement", "addition"]
//! by = "2027-02-10"
//! target = "ready"
//! recall = 0.95
//! ```
//!
//! A topic's priority also sets how firmly it is kept: priority 1 to 3 hold
//! it to a higher retention target than the course's, by default 0.95, 0.93,
//! and 0.91, or as `[retention-by-priority]` says.
//!
//! A key this version does not know is kept when the file is written, so
//! players that know more can share the file.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use parameter_course::{Course, Error};

use crate::err;
use crate::plan::matches;

/// The priority a topic has when the file gives none: the lowest.
pub const DEFAULT_PRIORITY: u8 = 4;

/// The retention target priorities 1, 2, and 3 hold a topic to, unless the
/// file says otherwise. Never below the course's own.
pub const RETENTION_BY_PRIORITY: [f32; 3] = [0.95, 0.93, 0.91];

/// The recall a Ready milestone asks for when it names none.
pub const READY_RECALL: f32 = 0.95;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub struct StudyFile {
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub source: String,
    /// The course's priority among the learner's courses, 1 to 4.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub priority: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub new_per_day: Option<u32>,
    /// Once this many minutes of the course are studied in a day, no new
    /// topic of it is started that day. Reviews go on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub minutes_per_day: Option<u32>,
    /// The course's retention target, in place of the learner's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub retention: Option<f32>,
    /// The retention target of priorities 1 to 3, by priority, as `"1" = 0.97`.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub retention_by_priority: BTreeMap<String, f32>,
    /// Up next, in the learner's order within each priority.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub order: Vec<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub topics: BTreeMap<String, TopicChoice>,
    #[serde(default, rename = "milestone", skip_serializing_if = "Vec::is_empty")]
    pub milestones: Vec<Milestone>,
    /// Keys this version does not know, kept as they were.
    #[serde(flatten)]
    pub rest: toml::Table,
}

/// What the learner chose for one topic. In the file, a bare state such as
/// `"later"` is short for a table with only that state.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct TopicChoice {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub state: Option<TopicState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub priority: Option<u8>,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub note: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum TopicState {
    /// Left out of what comes next, and its reviews stop, until brought back.
    Later,
    /// The learner already knows it: it is asked first, without its lesson,
    /// whatever it needs, and is learned once its questions are passed.
    Known,
}

impl<'de> Deserialize<'de> for TopicChoice {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Written {
            State(TopicState),
            Full {
                #[serde(default)]
                state: Option<TopicState>,
                #[serde(default)]
                priority: Option<u8>,
                #[serde(default)]
                note: String,
            },
        }
        Ok(match Written::deserialize(deserializer)? {
            Written::State(state) => TopicChoice {
                state: Some(state),
                ..TopicChoice::default()
            },
            Written::Full { state, priority, note } => TopicChoice { state, priority, note },
        })
    }
}

/// A goal: some topics, a date, and what must be true of them by it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export)]
pub struct Milestone {
    pub title: String,
    /// Topic name patterns, with `*` for any run of characters.
    pub topics: Vec<String>,
    /// `YYYY-MM-DD`.
    pub by: String,
    #[serde(default)]
    pub target: Target,
    /// For a Ready target: the recall each topic must have on the date.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recall: Option<f32>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum Target {
    /// Every topic learned.
    #[default]
    Learned,
    /// Every topic taught and passed once.
    Covered,
    /// On the date, recall of every topic at least `recall`. Reviews in the
    /// days before are timed to it.
    Ready,
}

impl StudyFile {
    pub fn parse(text: &str) -> Result<StudyFile, Error> {
        let file: StudyFile = toml::from_str(text).map_err(|e| err(e.message().to_string()))?;
        file.check()?;
        Ok(file)
    }

    pub fn to_toml(&self) -> String {
        toml::to_string_pretty(self).expect("a study file is always TOML")
    }

    fn check(&self) -> Result<(), Error> {
        let priority = |p: Option<u8>, what: &str| match p {
            Some(p) if !(1..=4).contains(&p) => Err(err(format!("{what}: priority is from 1 to 4, not {p}"))),
            _ => Ok(()),
        };
        priority(self.priority, "the course")?;
        let retention = |value: f32, what: &str| {
            if (0.5..=0.99).contains(&value) {
                Ok(())
            } else {
                Err(err(format!(
                    "{what}: a retention target is from 0.5 to 0.99, not {value}"
                )))
            }
        };
        if let Some(value) = self.retention {
            retention(value, "retention")?;
        }
        for (key, value) in &self.retention_by_priority {
            if !matches!(key.as_str(), "1" | "2" | "3") {
                return Err(err(format!(
                    "retention-by-priority: priority is 1, 2, or 3, not `{key}`"
                )));
            }
            retention(*value, &format!("retention-by-priority {key}"))?;
        }
        for (topic, choice) in &self.topics {
            priority(choice.priority, &format!("topic `{topic}`"))?;
        }
        for milestone in &self.milestones {
            if !is_date(&milestone.by) {
                return Err(err(format!(
                    "milestone `{}`: `by` is a date written YYYY-MM-DD, not `{}`",
                    milestone.title, milestone.by
                )));
            }
            if let Some(value) = milestone.recall {
                retention(value, &format!("milestone `{}`", milestone.title))?;
            }
        }
        Ok(())
    }

    /// A topic's priority, 1 to 4.
    pub fn priority_of(&self, topic: &str) -> u8 {
        self.topics
            .get(topic)
            .and_then(|choice| choice.priority)
            .unwrap_or(DEFAULT_PRIORITY)
    }

    pub fn is_later(&self, topic: &str) -> bool {
        self.topics
            .get(topic)
            .is_some_and(|choice| choice.state == Some(TopicState::Later))
    }

    pub fn is_known(&self, topic: &str) -> bool {
        self.topics
            .get(topic)
            .is_some_and(|choice| choice.state == Some(TopicState::Known))
    }

    /// The retention target a topic is held to: the course's, raised for a
    /// topic of priority 1 to 3. `learner` is the learner's own target, which
    /// the course's `retention` replaces when it is set.
    pub fn target_for(&self, topic: &str, learner: f32) -> f32 {
        let course = self.retention.unwrap_or(learner);
        let priority = self.priority_of(topic);
        if priority >= DEFAULT_PRIORITY {
            return course;
        }
        let raised = self
            .retention_by_priority
            .get(&priority.to_string())
            .copied()
            .unwrap_or(RETENTION_BY_PRIORITY[usize::from(priority - 1)]);
        raised.max(course).min(0.99)
    }

    /// Every topic of `course` in the learner's order: by priority, then the
    /// learner's `order`, then the author's order.
    pub fn ranked(&self, course: &Course) -> Vec<String> {
        let mut topics: Vec<(&String, usize)> = course.topics.iter().map(|(id, topic)| (id, topic.order)).collect();
        let place = |id: &str| self.order.iter().position(|one| one == id).unwrap_or(usize::MAX);
        topics.sort_by_key(|(id, order)| (self.priority_of(id), place(id), *order));
        topics.into_iter().map(|(id, _)| id.clone()).collect()
    }

    /// The order to teach in: the learner's, with what each topic needs moved
    /// to just before it, so a locked topic ranked high brings its
    /// prerequisites forward with it. The learner's own order is unchanged.
    pub fn teaching_order(&self, course: &Course) -> Vec<String> {
        let ranked = self.ranked(course);
        let mut placed = std::collections::BTreeSet::new();
        let mut out = Vec::new();
        fn place(
            id: &str,
            course: &Course,
            placed: &mut std::collections::BTreeSet<String>,
            out: &mut Vec<String>,
            path: &mut Vec<String>,
        ) {
            if placed.contains(id) || path.iter().any(|one| one == id) {
                return;
            }
            path.push(id.to_string());
            if let Some(topic) = course.topics.get(id) {
                for need in &topic.requires {
                    place(need, course, placed, out, path);
                }
            }
            path.pop();
            placed.insert(id.to_string());
            out.push(id.to_string());
        }
        for id in &ranked {
            place(id, course, &mut placed, &mut out, &mut Vec::new());
        }
        out
    }

    /// The topics a milestone holds, of those `course` has.
    pub fn milestone_topics(&self, milestone: &Milestone, course: &Course) -> Vec<String> {
        course
            .topics
            .keys()
            .filter(|id| milestone.topics.iter().any(|pattern| matches(pattern, id)))
            .cloned()
            .collect()
    }

    /// Set a topic's choice, dropping it from the file when it is the default.
    pub fn set_topic(&mut self, topic: &str, choice: TopicChoice) {
        if choice == TopicChoice::default() {
            self.topics.remove(topic);
        } else {
            self.topics.insert(topic.to_string(), choice);
        }
    }

    /// The milestones in a milestone file: one shared to load into a course,
    /// written as a study file is, with `[[milestone]]` tables, or as one
    /// milestone's keys at the top.
    pub fn milestones_in(text: &str) -> Result<Vec<Milestone>, Error> {
        // One milestone's keys at the top: its `topics` is a list, where a
        // study file's is a table, so it is read as a milestone first.
        if let Ok(one) = toml::from_str::<Milestone>(text) {
            let checked = StudyFile {
                milestones: vec![one],
                ..StudyFile::default()
            };
            checked.check()?;
            return Ok(checked.milestones);
        }
        let file = StudyFile::parse(text)?;
        if file.milestones.is_empty() {
            return Err(err("there is no milestone in it"));
        }
        Ok(file.milestones)
    }

    /// A milestone as a file to share: its course's source, and the milestone.
    pub fn milestone_file(source: &str, milestone: &Milestone) -> String {
        StudyFile {
            source: source.to_string(),
            milestones: vec![milestone.clone()],
            ..StudyFile::default()
        }
        .to_toml()
    }

    /// Add milestones, replacing any of the same title, in date order.
    pub fn merge_milestones(&mut self, loaded: Vec<Milestone>) {
        for milestone in loaded {
            self.milestones.retain(|one| one.title != milestone.title);
            self.milestones.push(milestone);
        }
        self.milestones.sort_by(|left, right| left.by.cmp(&right.by));
    }

    /// Follow a course's renamed topics: `renamed` maps an old name to the
    /// name now.
    pub fn follow(&mut self, renamed: &BTreeMap<String, String>) {
        let now = |name: &String| renamed.get(name).cloned().unwrap_or_else(|| name.clone());
        self.order = self.order.iter().map(now).collect();
        self.topics = std::mem::take(&mut self.topics)
            .into_iter()
            .map(|(name, choice)| (now(&name), choice))
            .collect();
        for milestone in &mut self.milestones {
            milestone.topics = milestone.topics.iter().map(now).collect();
        }
    }
}

/// `YYYY-MM-DD`, with a month and a day that can be.
fn is_date(text: &str) -> bool {
    let parts: Vec<&str> = text.split('-').collect();
    let number = |part: &str, len: usize| {
        (part.len() == len && part.bytes().all(|b| b.is_ascii_digit()))
            .then(|| part.parse::<u32>().ok())
            .flatten()
    };
    match parts.as_slice() {
        [year, month, day] => {
            number(year, 4).is_some()
                && number(month, 2).is_some_and(|m| (1..=12).contains(&m))
                && number(day, 2).is_some_and(|d| (1..=31).contains(&d))
        }
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FILE: &str = r#"
source = "github.com/someone/course"
priority = 2
order = ["b", "a"]
future-key = "kept"

[topics]
c = "later"
a = { priority = 1, note = "Hard." }

[[milestone]]
title = "Midterm"
topics = ["a", "b*"]
by = "2027-02-10"
"#;

    #[test]
    fn a_study_file_reads_short_and_long_topic_choices_and_keeps_unknown_keys() {
        let file = StudyFile::parse(FILE).unwrap();
        assert!(file.is_later("c"));
        assert_eq!(file.priority_of("a"), 1);
        assert_eq!(file.priority_of("b"), DEFAULT_PRIORITY);
        assert_eq!(file.topics["a"].note, "Hard.");
        assert_eq!(file.milestones[0].target, Target::Learned);
        let again = StudyFile::parse(&file.to_toml()).unwrap();
        assert_eq!(again, file);
        assert!(file.to_toml().contains("future-key = \"kept\""));
    }

    #[test]
    fn a_study_file_refuses_a_priority_out_of_range_and_a_date_it_cannot_read() {
        assert!(StudyFile::parse("[topics]\na = { priority = 5 }").is_err());
        assert!(StudyFile::parse("[[milestone]]\ntitle = \"x\"\ntopics = []\nby = \"soon\"").is_err());
    }

    #[test]
    fn priority_raises_a_topics_target_and_never_below_the_course() {
        let file = StudyFile::parse(FILE).unwrap();
        // `a` is priority 1, `b` the default.
        assert_eq!(file.target_for("a", 0.9), 0.95);
        assert_eq!(file.target_for("b", 0.9), 0.9);
        let firm = StudyFile::parse("retention = 0.97\n[topics]\na = { priority = 2 }\n").unwrap();
        assert_eq!(firm.target_for("a", 0.9), 0.97);
        let own = StudyFile::parse("[retention-by-priority]\n1 = 0.98\n[topics]\na = { priority = 1 }\n").unwrap();
        assert_eq!(own.target_for("a", 0.9), 0.98);
        assert!(StudyFile::parse("retention = 1.2").is_err());
        assert!(StudyFile::parse("[retention-by-priority]\n4 = 0.9").is_err());
    }

    #[test]
    fn a_shared_milestone_reads_back_and_replaces_one_of_its_title() {
        let file = StudyFile::parse(FILE).unwrap();
        let shared = StudyFile::milestone_file("github.com/someone/course", &file.milestones[0]);
        let loaded = StudyFile::milestones_in(&shared).unwrap();
        assert_eq!(loaded, file.milestones);
        // One milestone's keys at the top of a file read too.
        let bare = StudyFile::milestones_in("title = \"Final\"\ntopics = [\"*\"]\nby = \"2027-05-01\"\n").unwrap();
        assert_eq!(bare[0].title, "Final");
        assert!(StudyFile::milestones_in("title = \"Bad\"\ntopics = []\nby = \"soon\"\n").is_err());
        let mut mine = file.clone();
        let mut changed = file.milestones[0].clone();
        changed.by = "2027-03-01".into();
        mine.merge_milestones(vec![changed, bare[0].clone()]);
        assert_eq!(mine.milestones.len(), 2);
        assert_eq!(mine.milestones[0].by, "2027-03-01");
    }

    #[test]
    fn renamed_topics_are_followed_everywhere_the_file_names_them() {
        let mut file = StudyFile::parse(FILE).unwrap();
        file.follow(&BTreeMap::from([("a".to_string(), "alpha".to_string())]));
        assert_eq!(file.order, vec!["b", "alpha"]);
        assert_eq!(file.priority_of("alpha"), 1);
        assert_eq!(file.milestones[0].topics, vec!["alpha", "b*"]);
    }
}
