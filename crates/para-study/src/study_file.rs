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
//! target = "learned"
//! ```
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

    /// Every topic of `course` in the learner's order: by priority, then the
    /// learner's `order`, then the author's order.
    pub fn ranked(&self, course: &Course) -> Vec<String> {
        let mut topics: Vec<(&String, usize)> = course.topics.iter().map(|(id, topic)| (id, topic.order)).collect();
        let place = |id: &str| self.order.iter().position(|one| one == id).unwrap_or(usize::MAX);
        topics.sort_by_key(|(id, order)| (self.priority_of(id), place(id), *order));
        topics.into_iter().map(|(id, _)| id.clone()).collect()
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
    fn renamed_topics_are_followed_everywhere_the_file_names_them() {
        let mut file = StudyFile::parse(FILE).unwrap();
        file.follow(&BTreeMap::from([("a".to_string(), "alpha".to_string())]));
        assert_eq!(file.order, vec!["b", "alpha"]);
        assert_eq!(file.priority_of("alpha"), 1);
        assert_eq!(file.milestones[0].topics, vec!["alpha", "b*"]);
    }
}
