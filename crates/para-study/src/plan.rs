//! Study plans: what to study, written in a file.
//!
//! A plan is TOML. A course may ship plans in its `plans/` folder, such as
//! the review for an exam, and a learner keeps their own in Para's folder.
//! A plan picks topics and questions by name, with `*` for any run of
//! characters, and says how to ask them:
//!
//! ```toml
//! title = "Midterm 1"
//! description = "Everything up to fifths, practised until it is quick."
//! mode = "practice"
//! topics = ["higher", "octave", "fifth"]
//! exclude = ["fifth/hear-*"]
//! prefer = ["fifth"]
//! until = "2026-12-20"
//! ```
//!
//! Plans are Para's for now. Once their shape settles they are a candidate
//! for the Parameter specification.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use parameter_course::{Course, Error};

use crate::err;
use crate::scheduler::{Mode, Rules};

/// A plan as its file says it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case", deny_unknown_fields)]
pub struct Plan {
    pub title: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub description: String,
    /// The course it is for, by its source. Without it, a plan applies to
    /// any course whose names it matches.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub course: Option<String>,
    #[serde(default)]
    pub mode: Mode,
    /// Topics in play, by name pattern. Empty is every topic.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub topics: Vec<String>,
    /// Questions in play, by name pattern. Empty is every question of the
    /// topics in play.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub questions: Vec<String>,
    /// Topics and questions left out, by name pattern.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub exclude: Vec<String>,
    /// Topics whose questions come first, by name pattern.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub prefer: Vec<String>,
    /// Topics that may be started in a day.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub new_per_day: Option<u32>,
    /// The day the plan is for, such as an exam: `YYYY-MM-DD`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until: Option<String>,
}

impl Plan {
    /// Read a plan's file.
    pub fn parse(text: &str) -> Result<Plan, Error> {
        let plan: Plan = toml::from_str(text).map_err(|error| err(format!("not a plan: {}", error.message())))?;
        if plan.title.trim().is_empty() {
            return Err(err("a plan needs a `title`"));
        }
        if let Some(until) = &plan.until
            && !is_date(until)
        {
            return Err(err(format!(
                "`until = {until:?}` is not a date: write it as YYYY-MM-DD"
            )));
        }
        Ok(plan)
    }

    /// Write a plan as a file.
    pub fn to_toml(&self) -> String {
        toml::to_string(self).expect("a plan is plain data")
    }

    /// What this plan asks of the scheduler in `course`, and a note for each
    /// pattern that matches nothing there.
    pub fn resolve(&self, course: &Course) -> (Rules, Vec<String>) {
        let mut notes = Vec::new();
        let topic_of: std::collections::BTreeMap<&str, &str> = course
            .question_order
            .iter()
            .flat_map(|(topic, questions)| {
                questions
                    .iter()
                    .map(move |question| (question.as_str(), topic.as_str()))
            })
            .collect();
        let topic_names: Vec<&String> = course.topics.keys().collect();
        let question_names: Vec<&String> = course.questions.keys().collect();
        let mut matched = |patterns: &[String], names: &[&String], what: &str| -> BTreeSet<String> {
            let mut found = BTreeSet::new();
            for pattern in patterns {
                let hits: Vec<&String> = names.iter().copied().filter(|name| matches(pattern, name)).collect();
                if hits.is_empty() {
                    notes.push(format!("`{pattern}` matches no {what} of this course"));
                }
                found.extend(hits.into_iter().cloned());
            }
            found
        };
        let mut topics: Option<BTreeSet<String>> =
            (!self.topics.is_empty()).then(|| matched(&self.topics, &topic_names, "topic"));
        let mut questions: Option<BTreeSet<String>> =
            (!self.questions.is_empty()).then(|| matched(&self.questions, &question_names, "question"));
        // Questions name their topics: only those topics are in play.
        if let Some(questions) = &questions {
            let theirs: BTreeSet<String> = questions
                .iter()
                .filter_map(|question| topic_of.get(question.as_str()).map(|topic| (*topic).to_string()))
                .collect();
            topics = Some(match topics {
                Some(topics) => topics.intersection(&theirs).cloned().collect(),
                None => theirs,
            });
        }
        if !self.exclude.is_empty() {
            let out_topics: BTreeSet<String> = topic_names
                .iter()
                .filter(|name| self.exclude.iter().any(|pattern| matches(pattern, name)))
                .map(|name| (*name).clone())
                .collect();
            let out_questions: BTreeSet<String> = question_names
                .iter()
                .filter(|name| self.exclude.iter().any(|pattern| matches(pattern, name)))
                .map(|name| (*name).clone())
                .collect();
            let all_topics = || topic_names.iter().map(|name| (*name).clone()).collect::<BTreeSet<_>>();
            topics = Some(
                topics
                    .unwrap_or_else(all_topics)
                    .difference(&out_topics)
                    .cloned()
                    .collect(),
            );
            if !out_questions.is_empty() {
                let in_play = topics.clone().unwrap_or_default();
                let all_questions: BTreeSet<String> = topic_of
                    .iter()
                    .filter(|(_, topic)| in_play.contains(**topic))
                    .map(|(question, _)| (*question).to_string())
                    .collect();
                questions = Some(
                    questions
                        .unwrap_or(all_questions)
                        .difference(&out_questions)
                        .cloned()
                        .collect(),
                );
            }
        }
        let prefer = matched(&self.prefer, &topic_names, "topic");
        let rules = Rules {
            mode: self.mode,
            topics,
            questions,
            prefer,
            new_per_day: self.new_per_day,
            ..Rules::default()
        };
        (rules, notes)
    }
}

/// Whether `name` matches `pattern`, where `*` stands for any run of
/// characters, slashes included.
pub fn matches(pattern: &str, name: &str) -> bool {
    let parts: Vec<&str> = pattern.split('*').collect();
    if parts.len() == 1 {
        return pattern == name;
    }
    let (first, last) = (parts[0], parts[parts.len() - 1]);
    if !name.starts_with(first) || !name[first.len()..].ends_with(last) {
        return false;
    }
    let mut rest = &name[first.len()..name.len() - last.len()];
    for part in &parts[1..parts.len() - 1] {
        match rest.find(part) {
            Some(at) => rest = &rest[at + part.len()..],
            None => return false,
        }
    }
    true
}

fn is_date(text: &str) -> bool {
    let bytes = text.as_bytes();
    bytes.len() == 10
        && bytes[4] == b'-'
        && bytes[7] == b'-'
        && bytes
            .iter()
            .enumerate()
            .all(|(at, byte)| at == 4 || at == 7 || byte.is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_star_stands_for_any_run_of_characters() {
        assert!(matches("fifth", "fifth"));
        assert!(!matches("fifth", "fifth/a"));
        assert!(matches("*", "anything/at/all"));
        assert!(matches("algebra/*", "algebra/linear/two-step"));
        assert!(!matches("algebra/*", "algebraic"));
        assert!(matches("*/hear-*", "fifth/hear-the-fifth"));
        assert!(matches("a*c*e", "abcde"));
        assert!(!matches("a*c*e", "abde"));
    }

    #[test]
    fn a_plan_is_read_and_written_back() {
        let text = "title = \"Midterm 1\"\nmode = \"practice\"\ntopics = [\"fifth\", \"octave\"]\nnew-per-day = 2\nuntil = \"2026-12-20\"\n";
        let plan = Plan::parse(text).unwrap();
        assert_eq!(plan.mode, Mode::Practice);
        assert_eq!(plan.new_per_day, Some(2));
        assert_eq!(Plan::parse(&plan.to_toml()).unwrap(), plan);
    }

    #[test]
    fn a_bad_plan_says_what_is_wrong() {
        for (text, wanted) in [
            ("mode = \"practice\"\n", "missing field `title`"),
            ("title = \" \"\n", "needs a `title`"),
            ("title = \"T\"\nmode = \"cram\"\n", "unknown variant `cram`"),
            ("title = \"T\"\nweights = 1\n", "unknown field `weights`"),
            ("title = \"T\"\nuntil = \"next week\"\n", "YYYY-MM-DD"),
        ] {
            let message = Plan::parse(text).unwrap_err().message;
            assert!(message.contains(wanted), "{text}: {message}");
        }
    }
}
