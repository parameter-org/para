use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use parameter_course::{Answer as Given, Check, Course, Error, Question, Topic};
use parameter_log::{Lesson, Log, Writer};

use crate::err;
use crate::scheduler::{self, Answer, Graph, Kind, PASSES, Replay, Rules, TopicSpec, Why};

/// Where a topic stands for the learner.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum Status {
    Locked,
    New,
    Learning,
    Due,
    Retained,
}

/// What the app shows beside the session: each topic and where it stands.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CourseSnapshot {
    pub title: String,
    /// In teach order: by depth, then by title.
    pub topics: Vec<TopicCard>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct TopicCard {
    /// The topic's name.
    pub id: String,
    pub title: String,
    pub status: Status,
    /// Days until this topic is due. Zero when it is due now. Null until it
    /// is learned.
    pub due_in_days: Option<f32>,
    /// The chance of recall now, once the topic has been answered.
    pub recall: Option<f32>,
    pub successes: u32,
    pub answers: u32,
    /// The topic's group: its name up to the last `/`, empty at the top.
    pub group: String,
    /// The topics this one builds on.
    pub requires: Vec<String>,
    /// When the topic was first learned, in seconds since the epoch.
    #[ts(type = "number | null")]
    pub learned_at: Option<u64>,
    /// The chance of recall at the end of each of the last 30 days, oldest
    /// first, the last being now. Null on a day before the topic's first answer.
    pub recent: Vec<Option<f32>>,
}

/// One topic, in full: every answer, and recall over time, past and to come.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct TopicHistory {
    /// Each answer: when, in seconds since the epoch, and whether it was recalled.
    pub answers: Vec<HistoryAnswer>,
    /// Recall at evenly spaced times from the first answer to `until`.
    pub curve: Vec<CurvePoint>,
    /// Seconds since the epoch: now, and the end of the curve.
    #[ts(type = "number")]
    pub now: u64,
    #[ts(type = "number")]
    pub until: u64,
    /// The retention target, where the topic comes due.
    pub target: f32,
    /// Days until recall falls to 90%, by FSRS.
    pub stability: Option<f32>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct HistoryAnswer {
    #[ts(type = "number")]
    pub at: u64,
    pub recalled: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CurvePoint {
    #[ts(type = "number")]
    pub at: u64,
    pub recall: f32,
}

/// One place in the learner's queue.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct QueueItem {
    pub topic: String,
    pub title: String,
    pub question: String,
    pub kind: Kind,
    pub why: Why,
    pub recall: Option<f32>,
    /// Days since this question was last answered.
    pub last_asked_days: Option<f32>,
}

/// The learner's numbers for one day.
#[derive(Debug, Clone, Default, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct DayStats {
    /// Seconds spent answering and reading lessons. One answer or lesson
    /// counts at most ten minutes, so a card left open does not count as study.
    pub seconds: f64,
    pub answers: u32,
    pub passed: u32,
    pub lessons: u32,
    /// Topics answered for the first time.
    pub started: u32,
    /// Answers on a topic last answered at least half a day before: recall
    /// after a gap, and how many of those passed.
    pub recalls: u32,
    pub recalled: u32,
}

/// One topic's numbers.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct TopicStats {
    pub id: String,
    pub title: String,
    pub answers: u32,
    pub passed: u32,
    pub recall: Option<f32>,
    pub due_in_days: Option<f32>,
    /// Days since the topic was last answered.
    pub last_days: Option<f32>,
}

/// Everything the stats screen shows, worked out from the log.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Stats {
    /// Today first, then each day before it.
    pub days: Vec<DayStats>,
    /// Days in a row with at least one answer, ending today or yesterday.
    pub streak: u32,
    /// Reviews that come due on each of the next fourteen days, today first,
    /// with today's counting the ones already due.
    pub forecast: Vec<u32>,
    pub topics: Vec<TopicStats>,
    pub learned: u32,
    pub total: u32,
}

/// The next thing to show: a question, and the lesson that goes with it.
/// The page loads both by their course paths.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Step {
    pub kind: Kind,
    /// The lesson comes first: the topic is new to the learner.
    pub show_lesson: bool,
    pub has_lesson: bool,
    pub topic: String,
    pub title: String,
    /// The course path of the topic file, which holds the lesson.
    pub lesson_path: String,
    pub question_id: String,
    /// The course path of the question file.
    pub prompt_path: String,
    pub check: CheckView,
    /// Why the scheduler chose it.
    pub why: Why,
    pub successes: u32,
    pub answers: u32,
    /// Counted successes a topic needs before it is learned.
    pub passes: u32,
}

/// How the question is answered, for the page's keys and buttons. The
/// prompt draws the question itself, and the answer key stays here.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase", tag = "kind")]
#[ts(export)]
pub enum CheckView {
    /// `<Choice>`: each option's text, in order, for picking one by its key.
    Choice { options: Vec<String> },
    /// `<Input>`.
    Input,
    /// A component of the course's own answers.
    Custom,
}

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Reply {
    pub question_id: String,
    pub revealed: bool,
    /// What the learner typed into an `<Input>`.
    pub text: Option<String>,
    /// The option they picked, by its place, from 0.
    pub choice: Option<u32>,
    /// From 0 to 1: what a component reported. The check works out a choice's
    /// or a typed answer's score itself.
    pub score: Option<f64>,
    /// What a component says the learner did.
    pub response: Option<String>,
    /// Seconds from the question being shown to this reply.
    pub duration: Option<f64>,
}

#[derive(Debug, Clone, Default, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Outcome {
    pub logged: bool,
    /// From 0 to 1, once the answer is graded.
    pub score: Option<f64>,
    /// Whether the score reached the question's pass mark.
    pub passed: Option<bool>,
    pub correct: Option<bool>,
    /// The right answer, as plain text: the correct option, or the first
    /// accepted answer.
    pub answer: Option<String>,
}

/// A course being studied: a loaded course, its graph, and the learner's log
/// replayed. A session is opened once and then asked for one step after
/// another. It never reads the course folder: the course was loaded before.
pub struct Session {
    course: Course,
    retention: f32,
    graph: Graph,
    /// The version of the course, which the log records.
    version: Option<String>,
    /// Each lesson's and question's file, by its course path, as the log
    /// names it: a hash of the file as it was when the course was opened.
    hashes: BTreeMap<String, String>,
    /// The learner's whole log, read and merged, every course in it.
    log: Log,
    /// This session's file in the log.
    writer: Writer,
    /// This course's answers, joined to its questions as they are now.
    joined: Vec<Answer>,
    /// The log, replayed. Each new answer is added to it, so a step or an
    /// answer does not replay the log again.
    replay: Replay,
    /// What the learner and their plan ask of the scheduler.
    rules: Rules,
}

impl Session {
    /// Study a course, identified in the log by its source, at `version`, the
    /// tag or commit the log records with each line, when the player knows
    /// it. `log` is the learner's log, read; `writer` adds this session's
    /// lines to it.
    /// `retention` is the learner's target, from 0.5 through 0.99.
    pub fn open(
        course: Course,
        version: Option<String>,
        log: Log,
        writer: Writer,
        retention: f32,
    ) -> Result<Self, Error> {
        scheduler::check_target(retention)?;
        let graph = build_graph(&course.topics, &course.question_order)?;
        let files = course
            .topics
            .values()
            .map(|topic| topic.lesson_path())
            .chain(course.questions.values().map(|question| question.file.clone()));
        let hashes = files
            .filter_map(|path| {
                let bytes = std::fs::read(course.root.join(&path)).ok()?;
                Some((path, parameter_log::hash(&bytes)))
            })
            .collect();
        let mut session = Self {
            course,
            retention,
            version,
            hashes,
            log,
            writer,
            joined: Vec::new(),
            replay: Replay::new(&graph, &[])?,
            graph,
            rules: Rules::default(),
        };
        session.joined = session.joined_log();
        session.replay = Replay::new(&session.graph, &session.joined)?;
        Ok(session)
    }

    /// Read what other players, on this device or another, added to the log
    /// since it was read, and replay it when this course's answers changed.
    /// A player does this before it chooses what to ask.
    pub fn catch_up(&mut self) -> Result<(), Error> {
        if self.log.refresh()? {
            let joined = self.joined_log();
            if joined != self.joined {
                self.replay = Replay::new(&self.graph, &joined)?;
                self.joined = joined;
            }
        }
        Ok(())
    }

    /// Record that the lesson of `topic` was shown for `duration` seconds,
    /// when the learner left it.
    pub fn record_lesson(&mut self, topic: &str, duration: f64, now: u64) -> Result<(), Error> {
        let path = self
            .course
            .topics
            .get(topic)
            .map(|topic| topic.lesson_path())
            .ok_or_else(|| err(format!("missing topic `{topic}`")))?;
        let lesson = self.writer.lesson(Lesson {
            id: String::new(),
            at: now,
            course: self.course.manifest.source.clone(),
            version: self.version.clone(),
            hash: self.hashes.get(&path).cloned(),
            topic: topic.to_string(),
            duration: (duration.is_finite() && duration >= 0.0).then_some(duration),
            player: None,
        })?;
        self.log.insert_lesson(lesson);
        Ok(())
    }

    /// Ask the scheduler for what the learner and their plan want. The next
    /// step and the next answer follow these rules.
    pub fn set_rules(&mut self, rules: Rules) {
        self.rules = rules;
    }

    /// The learner's retention target, which a course or a topic may raise.
    pub fn retention(&self) -> f32 {
        self.retention
    }

    pub fn rules(&self) -> &Rules {
        &self.rules
    }

    /// The topic a question belongs to.
    pub fn topic_of(&self, question: &str) -> Option<&str> {
        self.course
            .question_order
            .iter()
            .find(|(_, questions)| questions.iter().any(|q| q == question))
            .map(|(topic, _)| topic.as_str())
    }

    /// Everything the scheduler would ask, in order, as things stand.
    pub fn queue(&self, now: u64) -> Result<Vec<QueueItem>, Error> {
        let queue = self.replay.queue(&self.graph, now, self.retention, &self.rules)?;
        Ok(queue
            .into_iter()
            .map(|queued| QueueItem {
                title: self
                    .course
                    .topics
                    .get(&queued.topic)
                    .map(|t| t.title.clone())
                    .unwrap_or_default(),
                topic: queued.topic,
                question: queued.question,
                kind: queued.kind,
                why: queued.why,
                recall: queued.recall,
                last_asked_days: queued.last_asked.map(|at| days(now.saturating_sub(at))),
            })
            .collect())
    }

    /// Topics started since `day_start`.
    pub fn started_since(&self, day_start: u64) -> u32 {
        self.replay.started_since(day_start)
    }

    /// The learner's numbers for this course over the `days` days up to
    /// `now`. `day_start` is when today began on the learner's clock.
    pub fn stats(&self, now: u64, day_start: u64, days_back: u32) -> Result<Stats, Error> {
        const CAP: f64 = 600.0;
        let day_of = |at: u64| -> Option<usize> {
            let index = if at >= day_start {
                0
            } else {
                (day_start - 1 - at) / 86_400 + 1
            };
            (index < u64::from(days_back)).then_some(index as usize)
        };
        let mut days_out = vec![DayStats::default(); days_back as usize];
        let mut by_topic: BTreeMap<&str, (u32, u32, u64)> = BTreeMap::new();
        let mut last_on_topic: BTreeMap<&str, u64> = BTreeMap::new();
        let mut ordered: Vec<&Answer> = self.joined.iter().collect();
        ordered.sort_by_key(|answer| answer.at);
        for answer in ordered {
            let Some(topic) = self.topic_of(&answer.question) else {
                continue;
            };
            let previous = last_on_topic.insert(topic, answer.at);
            let entry = by_topic.entry(topic).or_default();
            entry.0 += 1;
            entry.1 += u32::from(answer.passed);
            entry.2 = answer.at;
            let Some(index) = day_of(answer.at) else { continue };
            let day = &mut days_out[index];
            day.answers += 1;
            day.passed += u32::from(answer.passed);
            day.seconds += answer.duration.unwrap_or(0.0).clamp(0.0, CAP);
            match previous {
                None => day.started += 1,
                Some(before) if answer.at.saturating_sub(before) >= 43_200 => {
                    day.recalls += 1;
                    day.recalled += u32::from(answer.passed);
                }
                Some(_) => {}
            }
        }
        let lessons = parameter_log::join_lessons(&self.course, self.log.lessons_of(&self.course.manifest.source));
        for lesson in lessons {
            if let Some(index) = day_of(lesson.at) {
                days_out[index].lessons += 1;
                days_out[index].seconds += lesson.duration.unwrap_or(0.0).clamp(0.0, CAP);
            }
        }
        let streak_from = usize::from(days_out.first().is_some_and(|today| today.answers == 0));
        let streak = days_out
            .iter()
            .skip(streak_from)
            .take_while(|day| day.answers > 0)
            .count() as u32;

        let progress = self.replay.progress(&self.graph, now, self.retention)?;
        let mut forecast = vec![0u32; 14];
        let mut topics = Vec::new();
        for (id, topic) in &self.course.topics {
            let view = &progress.topics[id];
            if let Some(wait) = view.due_in_days {
                let index = wait.floor().max(0.0) as usize;
                if let Some(slot) = forecast.get_mut(index) {
                    *slot += 1;
                }
            }
            let (answers, passed, last) = by_topic.get(id.as_str()).copied().unwrap_or_default();
            topics.push(TopicStats {
                id: id.clone(),
                title: topic.title.clone(),
                answers,
                passed,
                recall: view.recall,
                due_in_days: view.due_in_days,
                last_days: (answers > 0).then(|| days(now.saturating_sub(last))),
            });
        }
        Ok(Stats {
            days: days_out,
            streak,
            forecast,
            learned: progress.topics.values().filter(|view| view.learned).count() as u32,
            total: progress.topics.len() as u32,
            topics,
        })
    }

    /// The lines of the log that could not be read.
    pub fn log_problems(&self) -> &[parameter_log::Problem] {
        self.log.problems()
    }

    /// The course this session studies.
    pub fn course(&self) -> &Course {
        &self.course
    }

    /// This course's answers, joined to the course, with each one added
    /// since. Answers that join no question are left out.
    pub fn answers(&self) -> &[Answer] {
        &self.joined
    }

    /// The log, with each line joined to the questions it is about in the
    /// current course.
    ///
    /// The logged string is the question's name: its topic's name, then its
    /// path under the topic. A question that is still there is itself. A
    /// topic that moved is followed through the course's `parameter.lock`, so
    /// a line can join several topics when one was split. A question that is
    /// gone still names its topic, so the line credits that topic through
    /// the topic's first question. A line whose topic is gone stays in the
    /// file and takes no part in replay.
    fn joined_log(&self) -> Vec<Answer> {
        parameter_log::join(&self.course, self.log.answers_to(&self.course.manifest.source))
    }

    #[cfg(test)]
    fn resolve_logged(&self, logged: &str) -> Vec<String> {
        parameter_log::resolve(&self.course, logged)
    }

    pub fn snapshot(&self, now: u64) -> Result<CourseSnapshot, Error> {
        let progress = self.replay.progress(&self.graph, now, self.retention)?;
        let mut cards = Vec::new();
        let days: Vec<u64> = (0..30u64).rev().map(|back| now.saturating_sub(back * 86_400)).collect();
        for (id, topic) in &self.course.topics {
            // When it comes due is by its own target, which its priority may raise.
            let own = self
                .replay
                .topic(&self.graph, id, now, self.rules.target_for(id, self.retention))?
                .expect("every topic has a view");
            let view = &own;
            let locked = !self.rules.known.contains(id)
                && topic.requires.iter().any(|required| !progress.topics[required].learned);
            cards.push((
                topic.order,
                TopicCard {
                    id: id.clone(),
                    title: topic.title.clone(),
                    status: status_of(view.learned, view.due, view.answers, locked),
                    due_in_days: view.due_in_days,
                    recall: view.recall,
                    successes: view.successes,
                    answers: view.answers,
                    group: id
                        .rsplit_once('/')
                        .map(|(group, _)| group.to_string())
                        .unwrap_or_default(),
                    requires: topic.requires.clone(),
                    learned_at: view.learned_at,
                    recent: self.replay.recall_over(id, &days),
                },
            ));
        }
        // The author's order: the order of the topics' folders.
        cards.sort_by_key(|(order, _)| *order);
        Ok(CourseSnapshot {
            title: self.course.manifest.title.clone(),
            topics: cards.into_iter().map(|(_, card)| card).collect(),
        })
    }

    /// One topic's answers and its recall over time, from its first answer
    /// to a little past when it next comes due.
    pub fn topic_history(&self, topic: &str, now: u64) -> Result<TopicHistory, Error> {
        let view = self
            .replay
            .topic(&self.graph, topic, now, self.rules.target_for(topic, self.retention))?
            .ok_or_else(|| err(format!("there is no topic `{topic}`")))?;
        let answers: Vec<HistoryAnswer> = self
            .replay
            .answers_to(topic)
            .into_iter()
            .map(|(at, recalled)| HistoryAnswer { at, recalled })
            .collect();
        let start = answers.first().map_or(now, |first| first.at);
        // Far enough ahead to see the topic come due, and at least a week.
        let ahead = view.due_in_days.map_or(7.0, |days| (days * 1.25).max(7.0));
        let until = now + (ahead * 86_400.0) as u64;
        const POINTS: u64 = 240;
        let step = ((until - start) / POINTS).max(1);
        let mut times: Vec<u64> = (0..=POINTS).map(|i| start + i * step).collect();
        // Each answer twice: just before, where recall had fallen to, and at it, where it jumps back.
        for answer in &answers {
            times.push(answer.at.saturating_sub(1));
            times.push(answer.at);
        }
        times.push(now);
        times.sort_unstable();
        times.dedup();
        let curve = times
            .iter()
            .zip(self.replay.recall_over(topic, &times))
            .filter_map(|(&at, recall)| recall.map(|recall| CurvePoint { at, recall }))
            .collect();
        Ok(TopicHistory {
            answers,
            curve,
            now,
            until,
            target: self.rules.target_for(topic, self.retention),
            stability: view.memory.map(|memory| memory.stability),
        })
    }

    /// The chance of recalling each of `topics` at `at`, from memory as it
    /// stands: `None` for a topic never answered.
    pub fn recall_at(&self, topics: &[String], at: u64) -> Vec<Option<f32>> {
        topics
            .iter()
            .map(|id| self.replay.recall_over(id, &[at]).first().copied().flatten())
            .collect()
    }

    pub fn current_step(&self, now: u64) -> Result<Option<Step>, Error> {
        let queue = self.replay.queue(&self.graph, now, self.retention, &self.rules)?;
        let Some(first) = queue.into_iter().next() else {
            return Ok(None);
        };
        let why = first.why;
        let chosen = scheduler::Next {
            continuing: why == Why::Continuing,
            task: scheduler::Task {
                topic: first.topic,
                question: first.question,
                kind: first.kind,
            },
        };
        let topic_id = &chosen.task.topic;
        let view = self
            .replay
            .topic(&self.graph, topic_id, now, self.retention)?
            .ok_or_else(|| err(format!("missing topic `{topic_id}`")))?;
        let question = self
            .course
            .questions
            .get(&chosen.task.question)
            .ok_or_else(|| err(format!("missing question `{}`", chosen.task.question)))?;
        let topic = &self.course.topics[topic_id];
        Ok(Some(Step {
            kind: chosen.task.kind,
            // A topic the learner says they know is checked without its lesson.
            show_lesson: chosen.task.kind == Kind::Teach && view.answers == 0 && !self.rules.known.contains(topic_id),
            has_lesson: !topic.lesson.is_empty(),
            topic: topic_id.clone(),
            title: topic.title.clone(),
            lesson_path: topic.lesson_path(),
            question_id: question.id.clone(),
            prompt_path: question.file.clone(),
            check: check_view(question),
            why,
            successes: view.successes,
            answers: view.answers,
            passes: PASSES,
        }))
    }

    pub fn submit_answer(&mut self, reply: &Reply, now: u64) -> Result<Outcome, Error> {
        let chosen = self
            .replay
            .next_with(&self.graph, now, self.retention, &self.rules)?
            .ok_or_else(|| err("nothing is due and nothing is ready to learn"))?;
        if reply.question_id != chosen.task.question {
            return Err(err("that is not the current question"));
        }
        let question = self
            .course
            .questions
            .get(&reply.question_id)
            .ok_or_else(|| err(format!("missing question `{}`", reply.question_id)))?;
        if reply.revealed {
            return Ok(Outcome {
                answer: question.check.answer_text(),
                ..Outcome::default()
            });
        }
        let graded = question.check.grade(
            &Given {
                text: reply.text.clone(),
                choice: reply.choice.map(|n| n as usize),
                score: reply.score,
                response: reply.response.clone(),
            },
            question.pass,
        )?;
        let (score, passed) = (graded.score, graded.passed);
        let answer = self.writer.answer(Answer {
            id: String::new(),
            at: now,
            course: self.course.manifest.source.clone(),
            version: self.version.clone(),
            hash: self.hashes.get(&question.file).cloned(),
            question: reply.question_id.clone(),
            score,
            passed,
            response: graded.response,
            duration: reply.duration.filter(|seconds| seconds.is_finite() && *seconds >= 0.0),
            effort: None,
            player: None,
        })?;
        // So that catching up does not count this player's own answer as news.
        self.log.insert(answer.clone());
        // An answer dated before the latest one, after the clock was set
        // back, has its place earlier in the replay.
        if self.replay.push(&self.graph, &answer).is_err() {
            self.joined.push(answer);
            self.replay = Replay::new(&self.graph, &self.joined)?;
        } else {
            self.joined.push(answer);
        }
        Ok(Outcome {
            logged: true,
            score: Some(score),
            passed: Some(passed),
            correct: graded.correct,
            answer: graded.answer,
        })
    }
}

fn build_graph(
    topics: &BTreeMap<String, Topic>,
    question_order: &BTreeMap<String, Vec<String>>,
) -> Result<Graph, Error> {
    let mut specs = Vec::new();
    for (id, topic) in topics {
        let questions = question_order.get(id).cloned().unwrap_or_default();
        if questions.is_empty() {
            return Err(err(format!("topic `{id}` has no questions")));
        }
        specs.push(TopicSpec {
            id: id.clone(),
            requires: topic.requires.clone(),
            questions,
            order: topic.order,
        });
    }
    Graph::new(specs)
}

fn check_view(question: &Question) -> CheckView {
    match &question.check {
        Check::Choice { options, .. } => CheckView::Choice {
            options: options.clone(),
        },
        Check::Input { .. } => CheckView::Input,
        Check::Custom => CheckView::Custom,
    }
}

fn days(seconds: u64) -> f32 {
    seconds as f32 / 86_400.0
}

fn status_of(learned: bool, due: bool, answers: u32, locked: bool) -> Status {
    if learned && due {
        Status::Due
    } else if learned {
        Status::Retained
    } else if locked && answers == 0 {
        Status::Locked
    } else if answers == 0 {
        Status::New
    } else {
        Status::Learning
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    use std::path::{Path, PathBuf};

    /// The log of a course a test wrote is inside it. An example course is
    /// only read, so its log is a folder that does not exist.
    fn log_of(root: &Path) -> PathBuf {
        if root.starts_with(std::env::temp_dir()) {
            root.join(".parameter/log")
        } else {
            std::env::temp_dir().join("parameter-no-log/log")
        }
    }

    const SOURCE: &str = "example.com/sums";

    fn open(root: &Path) -> Result<Session, Error> {
        let (course, diagnostics) = Course::load(root);
        let course = course.ok_or_else(|| {
            let first = diagnostics.into_iter().next().map(|d| d.message);
            err(first.unwrap_or_else(|| "the course did not load".into()))
        })?;
        let dir = log_of(root);
        Session::open(course, None, Log::open(&dir)?, Writer::new(&dir, "test"), 0.9)
    }

    fn snapshot(root: &Path, now: u64) -> Result<CourseSnapshot, Error> {
        open(root)?.snapshot(now)
    }

    fn current_step(root: &Path, now: u64) -> Result<Option<Step>, Error> {
        open(root)?.current_step(now)
    }

    fn submit_answer(root: &Path, reply: &Reply, now: u64) -> Result<Outcome, Error> {
        open(root)?.submit_answer(reply, now)
    }

    /// A private log in an example course can be from a real sitting.
    /// Replay rejects an answer dated after `now`.
    fn wall_now() -> u64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|elapsed| elapsed.as_secs())
            .unwrap_or(0)
    }

    fn topic(root: &Path, name: &str, header: &str, lesson: &str) {
        let dir = root.join("src").join(name);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("topic.mdx"), format!("+++\n{header}+++\n\n{lesson}\n")).unwrap();
    }

    /// Write a question: its prompt, then how it is answered.
    fn question(root: &Path, path: &str, answer: &str, prompt: &str) {
        let file = root.join(format!("src/{path}/question.mdx"));
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(
            file,
            format!("import {{ Choice, Option, Input }} from \"parameter\"\n\n{prompt}\n\n{answer}\n"),
        )
        .unwrap();
    }

    fn write_course(root: &Path) {
        let _ = fs::remove_dir_all(root);
        fs::create_dir_all(root.join("src/components")).unwrap();
        fs::write(
            root.join("parameter.toml"),
            "source = \"example.com/sums\"\ntitle = \"Sums\"\nparameter = \"0.1\"\n",
        )
        .unwrap();
        fs::write(
            root.join("src/components/Tap.tsx"),
            "import { useQuestion } from \"parameter\"\nexport default function Tap() {\n  const { answer } = useQuestion()\n  return <button onClick={() => answer(1)}>yes</button>\n}\n",
        )
        .unwrap();
        topic(root, "early", "", "Add small numbers.");
        topic(
            root,
            "late",
            "requires = [\"early\"]\n",
            "Use the sum inside a larger problem.",
        );
        question(root, "early/01-sum", "<Input answer=\"5\" />", "What is 2 + 3?");
        question(
            root,
            "early/02-sign",
            "<Choice>\n  <Option>5</Option>\n  <Option correct>-5</Option>\n</Choice>",
            "What is 4 + −9?",
        );
        question(
            root,
            "late/01-use",
            "<Input answer=\"both sides\" />",
            "Where is the step done?",
        );
        question(
            root,
            "late/02-tap",
            "",
            "import Tap from \"@/components/Tap.tsx\"\n\n<Tap />",
        );
    }

    fn typed(question: &str, text: &str, duration: f64) -> Reply {
        Reply {
            question_id: question.into(),
            revealed: false,
            text: Some(text.into()),
            choice: None,
            score: None,
            response: None,
            duration: Some(duration),
        }
    }

    #[test]
    fn a_plan_resolves_to_rules_and_the_session_asks_and_grades_by_them() {
        let root = std::env::temp_dir().join(format!("para-plan-{}", std::process::id()));
        write_course(&root);
        let mut session = open(&root).unwrap();
        let plan = crate::Plan::parse(
            "title = \"Signs\"\nmode = \"practice\"\nquestions = [\"early/sign\", \"late/*\"]\nprefer = [\"nope\"]\n",
        )
        .unwrap();
        let (rules, notes) = plan.resolve(session.course());
        // `late/*` matches questions of a locked topic; `nope` matches nothing, and says so.
        assert_eq!(rules.topics, Some(["early".to_string(), "late".to_string()].into()));
        assert_eq!(notes, vec!["`nope` matches no topic of this course".to_string()]);
        session.set_rules(rules);
        // Practice asks only the questions in play that are not locked.
        let queue = session.queue(1_000).unwrap();
        assert_eq!(
            queue.iter().map(|item| item.question.as_str()).collect::<Vec<_>>(),
            vec!["early/sign"]
        );
        let step = session.current_step(1_000).unwrap().unwrap();
        assert_eq!((step.question_id.as_str(), step.why), ("early/sign", Why::Practice));
        // An answer to the default schedule's question is not this plan's question.
        assert!(session.submit_answer(&typed("early/sum", "5", 3.0), 1_001).is_err());
        let outcome = session
            .submit_answer(
                &Reply {
                    choice: Some(1),
                    text: None,
                    ..typed("early/sign", "", 4.0)
                },
                1_002,
            )
            .unwrap();
        assert_eq!(outcome.passed, Some(true));
        assert_eq!(session.topic_of("late/use"), Some("late"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn stats_count_each_day_from_the_log() {
        let root = std::env::temp_dir().join(format!("para-stats-{}", std::process::id()));
        write_course(&root);
        let mut session = open(&root).unwrap();
        let day = 86_400;
        let start = 10 * day;
        // Yesterday: two answers on `early`. Today: one more after a gap, and a lesson.
        session
            .submit_answer(&typed("early/sum", "5", 12.0), start - day + 100)
            .unwrap();
        let step = session.current_step(start - day + 200).unwrap().unwrap();
        let wrong = Reply {
            choice: Some(0),
            text: None,
            ..typed(&step.question_id, "", 2000.0)
        };
        session.submit_answer(&wrong, start - day + 200).unwrap();
        let step = session.current_step(start + 50).unwrap().unwrap();
        session
            .submit_answer(&typed(&step.question_id, "5", 8.0), start + 50)
            .unwrap();
        session.record_lesson("early", 30.0, start + 60).unwrap();
        let stats = session.stats(start + 100, start, 7).unwrap();
        assert_eq!(stats.days.len(), 7);
        let (today, yesterday) = (&stats.days[0], &stats.days[1]);
        assert_eq!((today.answers, today.passed, today.lessons), (1, 1, 1));
        assert_eq!((yesterday.answers, yesterday.passed, yesterday.started), (2, 1, 1));
        // A miss left open for half an hour counts ten minutes.
        assert_eq!(yesterday.seconds, 12.0 + 600.0);
        assert_eq!(today.seconds, 8.0 + 30.0);
        // Today's answer came more than half a day after the last: a recall after a gap.
        assert_eq!((today.recalls, today.recalled), (1, 1));
        assert_eq!(stats.streak, 2);
        assert_eq!(stats.total, 2);
        let early = stats.topics.iter().find(|topic| topic.id == "early").unwrap();
        assert_eq!((early.answers, early.passed), (3, 2));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn the_host_follows_the_next_question_and_a_reveal_writes_nothing() {
        let root = std::env::temp_dir().join(format!("para-session-{}", std::process::id()));
        write_course(&root);
        let step = current_step(&root, 1_000).unwrap().unwrap();
        assert_eq!(step.topic, "early");
        assert_eq!(step.kind, Kind::Teach);
        assert!(step.show_lesson);
        let revealed = submit_answer(
            &root,
            &Reply {
                question_id: step.question_id.clone(),
                revealed: true,
                text: None,
                choice: None,
                score: None,
                response: None,
                duration: None,
            },
            1_001,
        )
        .unwrap();
        assert!(!revealed.logged);
        assert!(
            !snapshot(&root, 1_002)
                .unwrap()
                .topics
                .iter()
                .any(|card| card.answers > 0 && card.id == "early")
                || snapshot(&root, 1_002)
                    .unwrap()
                    .topics
                    .iter()
                    .find(|card| card.id == "early")
                    .unwrap()
                    .answers
                    == 0
        );

        let wrong = submit_answer(
            &root,
            &Reply {
                question_id: "late/use".into(),
                revealed: false,
                text: Some("no".into()),
                choice: None,
                score: None,
                response: None,
                duration: None,
            },
            1_003,
        );
        assert!(wrong.is_err());

        let step = current_step(&root, 1_004).unwrap().unwrap();
        assert!(matches!(step.check, CheckView::Input));
        let graded = submit_answer(
            &root,
            &Reply {
                question_id: step.question_id,
                revealed: false,
                text: Some("5".into()),
                choice: None,
                score: Some(0.0),
                response: None,
                duration: Some(3.5),
            },
            1_005,
        )
        .unwrap();
        assert!(graded.logged);
        assert_eq!((graded.score, graded.passed), (Some(1.0), Some(true)));
        let early = snapshot(&root, 1_006)
            .unwrap()
            .topics
            .into_iter()
            .find(|card| card.id == "early")
            .unwrap();
        assert_eq!(early.successes, 1);
        assert!(!matches!(early.status, Status::Due | Status::Retained));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn three_successes_write_a_memory_and_then_the_next_topic_is_taught() {
        let root = std::env::temp_dir().join(format!("parameter-master-{}", std::process::id()));
        write_course(&root);
        let mut now = 10_u64;
        for _ in 0..3 {
            let step = current_step(&root, now).unwrap().unwrap();
            assert_eq!(step.topic, "early");
            let (text, choice) = match &step.check {
                CheckView::Input => (Some("5".to_string()), None),
                CheckView::Choice { .. } => (None, Some(1)),
                other => panic!("early only has an input and a choice, got {other:?}"),
            };
            let graded = submit_answer(
                &root,
                &Reply {
                    question_id: step.question_id,
                    revealed: false,
                    text,
                    choice,
                    score: Some(0.0),
                    response: None,
                    duration: Some(3.5),
                },
                now,
            )
            .unwrap();
            assert_eq!((graded.score, graded.passed), (Some(1.0), Some(true)));
            now += 1;
        }
        let step = current_step(&root, now).unwrap().unwrap();
        assert_eq!(step.topic, "late");
        assert_eq!(step.kind, Kind::Teach);
        let revealed = submit_answer(
            &root,
            &Reply {
                question_id: step.question_id.clone(),
                revealed: true,
                text: None,
                choice: None,
                score: None,
                response: None,
                duration: None,
            },
            now + 1,
        )
        .unwrap();
        assert!(!revealed.logged);
        assert_eq!(revealed.answer.as_deref(), Some("both sides"));
        let still = current_step(&root, now + 2).unwrap().unwrap();
        assert_eq!(still.question_id, step.question_id);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn the_equations_course_loads_its_graph() {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../examples/equations");
        let now = wall_now();
        let snap = snapshot(&root, now).unwrap();
        assert_eq!(snap.topics.len(), 6);
        let session = open(&root).unwrap();
        let course = session.course();
        assert_eq!(
            course.topics["solving/both-sides"].requires,
            vec!["solving/two-step", "foundations/equality"]
        );
        // The folder is `02-solving/01-one-step`. The numbers order it and are not in its name.
        assert_eq!(course.topics["solving/one-step"].dir, "src/02-solving/01-one-step");
        assert!(matches!(
            course.questions["foundations/equality/keep-it-level"].check,
            Check::Custom
        ));
        assert!(!course.topics.contains_key("solving/inequalities"));
        assert_eq!(course.topics["solving/one-step"].title, "One-step equations");
        let step = current_step(&root, now).unwrap().unwrap();
        assert_eq!(step.topic, "foundations/integers");
        assert_eq!(step.kind, Kind::Teach);
        assert!(step.show_lesson);
        assert!(matches!(step.check, CheckView::Input));
    }

    #[test]
    fn the_intervals_course_loads_its_graph() {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../examples/intervals");
        let now = wall_now();
        let snap = snapshot(&root, now).unwrap();
        assert_eq!(snap.topics.len(), 4);
        let session = open(&root).unwrap();
        let course = session.course();
        assert!(course.question_order.values().all(|questions| questions.len() == 3));
        assert!(course.topics["frame"].requires.contains(&"fifth".to_string()));
        assert!(matches!(
            course.questions["higher/hear-the-higher"].check,
            Check::Custom
        ));
        assert!(matches!(course.questions["fifth/hear-the-fifth"].check, Check::Custom));
        let step = current_step(&root, now).unwrap().unwrap();
        assert_eq!(step.topic, "higher");
        assert_eq!(step.kind, Kind::Teach);
        assert!(step.show_lesson);
        assert!(step.has_lesson);
        assert_eq!(step.lesson_path, "src/01-higher/topic.mdx");
        assert_eq!(step.prompt_path, "src/01-higher/01-which-is-higher/question.mdx");
        assert!(matches!(step.check, CheckView::Input));
        let octave = snap.topics.iter().find(|card| card.id == "octave").unwrap();
        assert_eq!(octave.status, Status::Locked);
    }

    #[test]
    fn a_partial_last_line_is_not_an_answer() {
        let root = std::env::temp_dir().join(format!("parameter-partial-{}", std::process::id()));
        write_course(&root);
        let path = root.join(".parameter/log/test-2026-01-aaaa.jsonl");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(
            &path,
            "{\"kind\":\"answer\",\"id\":\"t1\",\"course\":\"example.com/sums\",\"at\":1,\"question\":\"early/01-sum\",\"score\":1,\"passed\":true}\n{\"kind\":\"answer\",\"id\":\"t2\",\"course\":\"example.com/sums\",\"at\":2,\"question\":\"early/01-sum\",\"score\":1,\"passed\":true}",
        )
        .unwrap();
        let early = snapshot(&root, 10)
            .unwrap()
            .topics
            .into_iter()
            .find(|card| card.id == "early")
            .unwrap();
        assert_eq!(early.successes, 1);
        assert_eq!(early.answers, 1);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn the_learners_order_is_kept_as_set_and_taught_with_prerequisites_first() {
        let root = std::env::temp_dir().join(format!("parameter-order-{}", std::process::id()));
        write_course(&root);
        let session = open(&root).unwrap();
        let file = crate::StudyFile::parse("order = [\"late\", \"early\"]").unwrap();
        // The list shows the order as set; the scheduler teaches what `late` needs first.
        assert_eq!(file.ranked(session.course()), vec!["late", "early"]);
        assert_eq!(file.teaching_order(session.course()), vec!["early", "late"]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_renamed_topic_starts_over_and_a_line_for_a_gone_topic_is_left_out() {
        let root = std::env::temp_dir().join(format!("parameter-move-{}", std::process::id()));
        write_course(&root);
        let path = root.join(".parameter/log/test-2026-01-aaaa.jsonl");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(
            &path,
            "{\"kind\":\"answer\",\"id\":\"t3\",\"course\":\"example.com/sums\",\"at\":1,\"question\":\"early/01-sum\",\"score\":1,\"passed\":true}\n{\"kind\":\"answer\",\"id\":\"t4\",\"course\":\"example.com/sums\",\"at\":2,\"question\":\"gone/01\",\"score\":1,\"passed\":true}\n",
        )
        .unwrap();
        fs::rename(root.join("src/early"), root.join("src/sums")).unwrap();
        topic(&root, "late", "requires = [\"sums\"]\n", "Later.");
        // A topic's name is its path, so a renamed topic is a new topic. The
        // lines for names that are not in the course are left out, and the
        // course still loads.
        let snap = snapshot(&root, 10).unwrap();
        let sums = snap.topics.iter().find(|card| card.id == "sums").unwrap();
        assert_eq!(sums.answers, 0);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_topic_the_lock_file_says_moved_keeps_its_progress_and_a_split_credits_each_part() {
        let root = std::env::temp_dir().join(format!("parameter-lock-{}", std::process::id()));
        write_course(&root);
        let path = root.join(".parameter/log/test-2026-01-aaaa.jsonl");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let first = open(&root).unwrap().course().question_order["early"][0].clone();
        fs::write(
            &path,
            format!("{{\"kind\":\"answer\",\"id\":\"t5\",\"course\":\"example.com/sums\",\"at\":1,\"question\":\"{first}\",\"score\":1,\"passed\":true}}\n"),
        )
        .unwrap();
        // `early` became `sums`, which was later split into `sums` and `carries`.
        fs::rename(root.join("src/early"), root.join("src/sums")).unwrap();
        topic(&root, "late", "requires = [\"sums\"]\n", "Later.");
        topic(&root, "carries", "", "Carry the ten.");
        question(&root, "carries/one", "<Input answer=\"1\" />", "Carry?");
        fs::write(
            root.join("parameter.lock"),
            "[[moved]]\nfrom = \"early\"\nto = [\"sums\", \"carries\"]\n",
        )
        .unwrap();
        let session = open(&root).unwrap();
        let joined: Vec<&str> = session.answers().iter().map(|a| a.question.as_str()).collect();
        let renamed = first.replacen("early", "sums", 1);
        assert_eq!(joined, vec![renamed.as_str(), "carries/one"]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_question_in_a_group_is_joined_by_its_whole_path() {
        let root = std::env::temp_dir().join(format!("parameter-deep-{}", std::process::id()));
        write_course(&root);
        question(&root, "early/harder/carry", "<Input answer=\"12\" />", "What is 7 + 5?");
        let course = open(&root).unwrap();
        // The topic is the longest start of the name that is a topic. A
        // question that is gone counts for its topic's first question.
        assert_eq!(course.resolve_logged("early/harder/carry"), vec!["early/harder/carry"]);
        assert_eq!(
            course.resolve_logged("early/harder/gone"),
            vec![course.course().question_order["early"][0].clone()]
        );
        assert!(course.resolve_logged("nowhere/harder/carry").is_empty());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_deleted_question_keeps_credit_on_its_topic() {
        let root = std::env::temp_dir().join(format!("parameter-drop-{}", std::process::id()));
        write_course(&root);
        let path = root.join(".parameter/log/test-2026-01-aaaa.jsonl");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(
            &path,
            "{\"kind\":\"answer\",\"id\":\"t6\",\"course\":\"example.com/sums\",\"at\":1,\"question\":\"early/02-sign\",\"score\":1,\"passed\":true}\n",
        )
        .unwrap();
        fs::remove_dir_all(root.join("src/early/02-sign")).unwrap();
        let early = snapshot(&root, 10)
            .unwrap()
            .topics
            .into_iter()
            .find(|card| card.id == "early")
            .unwrap();
        assert_eq!(early.answers, 1);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn two_viewers_open_at_once_see_each_others_answers() {
        let root = std::env::temp_dir().join(format!("parameter-two-{}", std::process::id()));
        write_course(&root);
        let mut one = open(&root).unwrap();
        let mut two = open(&root).unwrap();
        let step = one.current_step(1_000).unwrap().unwrap();
        one.submit_answer(
            &Reply {
                question_id: step.question_id.clone(),
                revealed: false,
                text: Some("anything".into()),
                choice: Some(0),
                score: Some(1.0),
                response: None,
                duration: None,
            },
            1_001,
        )
        .unwrap();
        assert_eq!(one.answers().len(), 1);
        // The second viewer has not looked yet, then catches up before it
        // chooses, and has the same answer once.
        assert_eq!(two.answers().len(), 0);
        two.catch_up().unwrap();
        assert_eq!(two.answers().len(), 1);
        two.catch_up().unwrap();
        assert_eq!(two.answers().len(), 1);
        // Each viewer wrote, or would write, a file of its own.
        let files = fs::read_dir(log_of(&root)).unwrap().count();
        assert_eq!(files, 1);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_lesson_and_an_answer_are_logged_with_the_file_they_showed() {
        let root = std::env::temp_dir().join(format!("parameter-shown-{}", std::process::id()));
        write_course(&root);
        let mut session = open(&root).unwrap();
        session.record_lesson("early", 12.5, 1_000).unwrap();
        let step = session.current_step(1_001).unwrap().unwrap();
        session
            .submit_answer(
                &Reply {
                    question_id: step.question_id.clone(),
                    revealed: false,
                    text: Some("anything".into()),
                    choice: Some(0),
                    score: Some(1.0),
                    response: None,
                    duration: None,
                },
                1_002,
            )
            .unwrap();
        let log = Log::open(log_of(&root)).unwrap();
        let lessons = log.lessons_of(SOURCE);
        assert_eq!(lessons.len(), 1);
        assert_eq!((lessons[0].topic.as_str(), lessons[0].duration), ("early", Some(12.5)));
        let lesson_file = fs::read(root.join("src/early/topic.mdx")).unwrap();
        assert_eq!(
            lessons[0].hash.as_deref(),
            Some(parameter_log::hash(&lesson_file).as_str())
        );
        let answers = log.answers_to(SOURCE);
        assert_eq!(answers.len(), 1);
        let question_file = fs::read(root.join(&session.course().questions[&step.question_id].file)).unwrap();
        assert_eq!(
            answers[0].hash.as_deref(),
            Some(parameter_log::hash(&question_file).as_str())
        );
        // The test gives no version, so there is none to record.
        assert_eq!(answers[0].version, None);
        assert!(session.record_lesson("nowhere", 1.0, 1_003).is_err());
        let _ = fs::remove_dir_all(&root);
    }
}
