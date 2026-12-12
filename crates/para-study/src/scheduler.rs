//! Deterministic choice of the next question.
//!
//! Parameter's own scheduler. It is one way to choose questions, and not part
//! of the standard: another player may choose by other rules.
//!
//! Authored records are the topic, the questions that probe it, and the
//! topics it requires. The only learner
//! record is an answer: a time, a question, and a result. Memory is replayed
//! from that log and is never stored. `next_question` is a pure function of
//! the graph, the log, the clock, and the retention target.
//!
//! The memory model is FSRS, from the `fsrs` crate, with its default
//! parameters. A topic is one FSRS card. Every answer on any of the topic's
//! questions is a review of that card, and [`Grade::of`] is how a result
//! becomes one of FSRS's four grades. This file adds what FSRS does not have:
//! which topic may be taught next, and when a topic counts as learned.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::LazyLock;

use fsrs::{FSRS, FSRSItem, FSRSReview, MemoryState};
use serde::Serialize;
use ts_rs::TS;

use parameter_course::Error;

use crate::err;

/// Counted successes a topic needs before it is learned. A miss takes the
/// most recent one back.
pub const PASSES: u32 = 3;

const DAY_SECONDS: f32 = 86_400.0;

static MODEL: LazyLock<FSRS> = LazyLock::new(FSRS::default);

/// One memory atom. Questions are equivalent probes of this claim.
#[derive(Debug, Clone, PartialEq)]
pub struct TopicSpec {
    pub id: String,
    pub requires: Vec<String>,
    pub questions: Vec<String>,
    /// The topic's place in the course, in path order. It decides between
    /// topics that are otherwise equal.
    pub order: usize,
}

/// An answer from the log, joined to the course. The scheduler calls it an
/// answer: one review of one card.
pub use parameter_log::{Answer, Effort};

/// The answer whose result gives `grade`: a miss for Again, a full score
/// for the rest, with the effort Hard and Easy stand for. For tests and
/// simulations that think in grades.
pub fn graded(at: u64, question: impl Into<String>, grade: Grade) -> Answer {
    let passed = grade != Grade::Again;
    Answer {
        id: String::new(),
        at,
        course: String::new(),
        version: None,
        hash: None,
        question: question.into(),
        score: if passed { 1.0 } else { 0.0 },
        passed,
        response: None,
        duration: None,
        player: None,
        effort: match grade {
            Grade::Hard => Some(Effort::Hard),
            Grade::Easy => Some(Effort::Easy),
            _ => None,
        },
    }
}

/// FSRS's four grades. This scheduler's, not the course format's: a course
/// reports results, and [`Grade::of`] reads one as a grade.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Grade {
    Again = 1,
    Hard = 2,
    Good = 3,
    Easy = 4,
}

impl Grade {
    /// A result as an FSRS grade. An answer that did not pass is a lapse,
    /// Again. One that passed is Good, or Hard or Easy when the learner told
    /// the player how it felt. The score beyond passing and the duration
    /// are not used yet.
    pub fn of(answer: &Answer) -> Grade {
        match (answer.passed, answer.effort) {
            (false, _) => Grade::Again,
            (true, Some(Effort::Hard)) => Grade::Hard,
            (true, Some(Effort::Easy)) => Grade::Easy,
            (true, None) => Grade::Good,
        }
    }

    /// True for every grade but Again.
    pub fn recalled(self) -> bool {
        self != Grade::Again
    }
}

impl From<Grade> for u8 {
    fn from(grade: Grade) -> u8 {
        grade as u8
    }
}

/// The FSRS state of a topic, and when it was last reviewed.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Memory {
    /// Days until recall falls to 90%.
    pub stability: f32,
    /// From 1, easy, to 10, hard.
    pub difficulty: f32,
    /// The second stability trace FSRS-7 keeps.
    pub stability_fast: f32,
    /// The time of the last review.
    pub last: u64,
}

impl Memory {
    fn state(self) -> MemoryState {
        MemoryState {
            stability: self.stability,
            difficulty: self.difficulty,
            stability_fast: self.stability_fast,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct TopicView {
    pub id: String,
    /// Counted successes while the topic was being learned.
    pub successes: u32,
    /// Answers while the topic was being learned.
    pub answers: u32,
    /// True once the topic has its three counted successes.
    pub learned: bool,
    pub memory: Option<Memory>,
    /// The chance of recall now, by FSRS.
    pub recall: Option<f32>,
    /// Learned, and recall has fallen to the target.
    pub due: bool,
    /// Days until recall falls to the target. Zero when it already has.
    pub due_in_days: Option<f32>,
    pub depth: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Progress {
    pub topics: BTreeMap<String, TopicView>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum Kind {
    /// A topic that is not learned yet.
    Teach,
    /// A retrieval of a learned topic.
    Review,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Task {
    pub topic: String,
    pub question: String,
    pub kind: Kind,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Next {
    pub task: Task,
    /// True when a topic that has already been started is continued.
    pub continuing: bool,
}

#[derive(Debug, Clone)]
struct Topic {
    id: String,
    requires: BTreeSet<String>,
    questions: Vec<String>,
    depth: u32,
    order: usize,
}

#[derive(Debug, Clone, Default)]
struct TopicState {
    /// Questions whose success currently counts, oldest first.
    passed: Vec<String>,
    answers: u32,
    learned: bool,
    memory: Option<Memory>,
    reviews: u32,
}

/// The authored course: topics, question ids, and prerequisites.
#[derive(Debug, Clone)]
pub struct Graph {
    topics: BTreeMap<String, Topic>,
    /// Question id to topic id.
    questions: BTreeMap<String, String>,
}

impl Graph {
    pub fn new(topics: Vec<TopicSpec>) -> Result<Self, Error> {
        if topics.is_empty() {
            return Err(err("graph has no topics"));
        }
        let mut by_id: BTreeMap<String, Topic> = BTreeMap::new();
        let mut questions: BTreeMap<String, String> = BTreeMap::new();

        for spec in topics {
            if spec.id.is_empty() {
                return Err(err("a topic has no name"));
            }
            if by_id.contains_key(&spec.id) {
                return Err(err(format!("duplicate topic '{}'", spec.id)));
            }
            if spec.questions.is_empty() {
                return Err(err(format!("topic '{}' has no questions", spec.id)));
            }
            for question in &spec.questions {
                if question.is_empty() {
                    return Err(err("empty question id"));
                }
                if questions.contains_key(question) {
                    return Err(err(format!("duplicate question '{question}'")));
                }
                questions.insert(question.clone(), spec.id.clone());
            }
            by_id.insert(
                spec.id.clone(),
                Topic {
                    id: spec.id,
                    requires: spec.requires.into_iter().collect(),
                    questions: spec.questions,
                    depth: 0,
                    order: spec.order,
                },
            );
        }

        for (id, topic) in &by_id {
            for required in &topic.requires {
                if required == id {
                    return Err(err(format!("topic '{id}' requires itself")));
                }
                if !by_id.contains_key(required) {
                    return Err(err(format!("topic '{id}' requires unknown '{required}'")));
                }
            }
        }
        let requires: BTreeMap<String, Vec<String>> = by_id
            .iter()
            .map(|(id, topic)| (id.clone(), topic.requires.iter().cloned().collect()))
            .collect();
        ensure_acyclic(&requires, "prerequisite")?;

        let ids: Vec<String> = by_id.keys().cloned().collect();
        let mut depths = BTreeMap::new();
        for id in &ids {
            depth_of(id, &requires, &mut depths);
        }
        for id in &ids {
            by_id.get_mut(id).expect("the id came from the map").depth = depths[id];
        }

        Ok(Graph {
            topics: by_id,
            questions,
        })
    }
}

/// Replay the log. `target` decides `due` and does not change memory.
pub fn progress(graph: &Graph, answers: &[Answer], now: u64, target: f32) -> Result<Progress, Error> {
    Replay::new(graph, answers)?.progress(graph, now, target)
}

/// The next question to answer. `None` means nothing is ready to teach and
/// nothing is due.
pub fn next_question(graph: &Graph, answers: &[Answer], now: u64, target: f32) -> Result<Option<Next>, Error> {
    Replay::new(graph, answers)?.next_question(graph, now, target)
}

/// A log that has been replayed: what every topic's memory is after it.
///
/// Replaying is the only work that grows with the log. An app that holds a
/// course open keeps this, asks it for each step, and adds each new answer
/// to it, so that an answer costs one review and not the whole log again.
/// It holds nothing the log does not: [`Replay::new`] over the same answers
/// gives the same value.
#[derive(Debug, Clone)]
pub struct Replay {
    states: BTreeMap<String, TopicState>,
    /// The time of the latest answer, and its topic.
    latest: Option<(u64, String)>,
}

impl Replay {
    /// Replay `answers` in order of `(at, position)`. The log gives them in
    /// its order, `(at, id)`, so that is the order they are replayed in.
    pub fn new(graph: &Graph, answers: &[Answer]) -> Result<Self, Error> {
        let mut ordered: Vec<(usize, &Answer)> = answers.iter().enumerate().collect();
        ordered.sort_by_key(|(index, answer)| (answer.at, *index));
        let mut replay = Replay {
            states: graph
                .topics
                .keys()
                .map(|id| (id.clone(), TopicState::default()))
                .collect(),
            latest: None,
        };
        for (_, answer) in ordered {
            replay.apply(graph, answer)?;
        }
        Ok(replay)
    }

    /// Add one answer made at or after the latest one. An earlier answer
    /// is refused, because it would have to be replayed in its place: build
    /// a new replay from the whole log.
    pub fn push(&mut self, graph: &Graph, answer: &Answer) -> Result<(), Error> {
        if self.latest.as_ref().is_some_and(|(at, _)| answer.at < *at) {
            return Err(err("answer is earlier than the latest one"));
        }
        self.apply(graph, answer)
    }

    fn apply(&mut self, graph: &Graph, answer: &Answer) -> Result<(), Error> {
        let topic_id = graph
            .questions
            .get(&answer.question)
            .ok_or_else(|| err(format!("unknown question '{}'", answer.question)))?;
        let topic = &graph.topics[topic_id];
        let state = self.states.get_mut(topic_id).expect("every topic has a state");
        // Every answer is an FSRS review of the topic, from the first one.
        let grade = Grade::of(answer);
        state.memory = Some(review(state.memory, grade, answer.at)?);
        if state.learned {
            state.reviews = state.reviews.saturating_add(1);
        } else {
            state.answers = state.answers.saturating_add(1);
            if grade.recalled() {
                // A repeat counts only once every question has a counted
                // success, so three counted successes cover three questions
                // whenever the topic has three.
                let standing = state.passed.contains(&answer.question);
                let covered = topic.questions.iter().all(|question| state.passed.contains(question));
                if !standing || covered {
                    state.passed.push(answer.question.clone());
                }
            } else {
                state.passed.pop();
            }
            state.learned = state.passed.len() >= PASSES as usize;
        }
        match &mut self.latest {
            Some((at, latest)) if latest == topic_id => *at = answer.at,
            latest => *latest = Some((answer.at, topic_id.clone())),
        }
        Ok(())
    }

    fn check(&self, now: u64, target: f32) -> Result<(), Error> {
        check_target(target)?;
        if self.latest.as_ref().is_some_and(|(at, _)| *at > now) {
            return Err(err("answer is later than now"));
        }
        Ok(())
    }

    /// Where every topic stands at `now`. `target` decides `due` and does
    /// not change memory.
    pub fn progress(&self, graph: &Graph, now: u64, target: f32) -> Result<Progress, Error> {
        self.check(now, target)?;
        let topics = graph
            .topics
            .keys()
            .map(|id| (id.clone(), self.view(graph, id, now, target)))
            .collect();
        Ok(Progress { topics })
    }

    /// Where one topic stands at `now`.
    pub fn topic(&self, graph: &Graph, id: &str, now: u64, target: f32) -> Result<Option<TopicView>, Error> {
        self.check(now, target)?;
        Ok(graph.topics.contains_key(id).then(|| self.view(graph, id, now, target)))
    }

    fn view(&self, graph: &Graph, id: &str, now: u64, target: f32) -> TopicView {
        let state = &self.states[id];
        let due_in_days = state.memory.filter(|_| state.learned).map(|memory| {
            let whole = MODEL.interval_at_retrievability(memory.state(), target);
            (whole - days_between(memory.last, now)).max(0.0)
        });
        TopicView {
            id: id.to_string(),
            successes: state.passed.len() as u32,
            answers: state.answers,
            learned: state.learned,
            memory: state.memory,
            recall: state.memory.map(|memory| recall_at(memory, now)),
            due: is_due(state, now, target),
            due_in_days,
            depth: graph.topics[id].depth,
        }
    }

    /// The next question to answer. `None` means nothing is ready to teach
    /// and nothing is due.
    pub fn next_question(&self, graph: &Graph, now: u64, target: f32) -> Result<Option<Next>, Error> {
        self.check(now, target)?;
        let states = &self.states;
        if let Some(topic_id) = open_topic(graph, states) {
            let topic = &graph.topics[topic_id];
            let state = &states[topic_id];
            return Ok(Some(Next {
                task: Task {
                    topic: topic_id.to_string(),
                    question: pick_teach(&topic.questions, state.answers, &state.passed),
                    kind: Kind::Teach,
                },
                continuing: true,
            }));
        }

        // The topic just answered is the one to set aside.
        let avoid = self.latest.as_ref().map(|(_, topic)| topic.as_str());
        let mut candidates = Vec::new();
        for (id, topic) in &graph.topics {
            let state = &states[id];
            let kind = if state.learned {
                if !is_due(state, now, target) {
                    continue;
                }
                Kind::Review
            } else if topic.requires.iter().all(|required| states[required].learned) {
                Kind::Teach
            } else {
                continue;
            };
            let question = if state.learned {
                pick_question(&topic.questions, state.reviews)
            } else {
                pick_teach(&topic.questions, state.answers, &state.passed)
            };
            candidates.push(Candidate {
                id: id.clone(),
                kind,
                recall: state.memory.map_or(0.0, |memory| recall_at(memory, now)),
                order: topic.order,
                question,
            });
        }
        if candidates.is_empty() {
            return Ok(None);
        }
        if let Some(previous) = avoid
            && candidates.iter().any(|candidate| candidate.id != previous)
        {
            candidates.retain(|candidate| candidate.id != previous);
        }
        // A due review comes before a new topic, so new topics never outrun
        // the reviews they leave behind.
        candidates.sort_by(|left, right| {
            let reviews_first = |kind: Kind| u8::from(kind == Kind::Teach);
            reviews_first(left.kind)
                .cmp(&reviews_first(right.kind))
                .then_with(|| right.recall.total_cmp(&left.recall))
                .then_with(|| left.order.cmp(&right.order))
                .then_with(|| left.id.cmp(&right.id))
        });
        let chosen = candidates.remove(0);
        Ok(Some(Next {
            task: Task {
                topic: chosen.id,
                question: chosen.question,
                kind: chosen.kind,
            },
            continuing: false,
        }))
    }
}

struct Candidate {
    id: String,
    /// The question this topic would ask.
    question: String,
    kind: Kind,
    recall: f32,
    /// The topic's place in the course.
    order: usize,
}

/// One FSRS review at `at`.
///
/// `memory_state` steps a card through the reviews it is given, from the
/// state it is given, so one review from the current state is the next
/// state. It is the same step as `next_states`, which works out all four
/// ratings and an interval for each, when only one state is wanted.
fn review(memory: Option<Memory>, grade: Grade, at: u64) -> Result<Memory, Error> {
    let step = FSRSReview {
        rating: u32::from(u8::from(grade)),
        delta_t: memory.map_or(0.0, |memory| days_between(memory.last, at)),
    };
    let state = MODEL
        .memory_state(FSRSItem { reviews: vec![step] }, memory.map(Memory::state))
        .map_err(|error| err(format!("the memory model refused a review: {error}")))?;
    Ok(Memory {
        stability: state.stability,
        difficulty: state.difficulty,
        stability_fast: state.stability_fast,
        last: at,
    })
}

fn days_between(earlier: u64, later: u64) -> f32 {
    later.saturating_sub(earlier) as f32 / DAY_SECONDS
}

fn recall_at(memory: Memory, now: u64) -> f32 {
    MODEL
        .current_retrievability(memory.state(), days_between(memory.last, now))
        .clamp(0.0, 1.0)
}

fn is_due(state: &TopicState, now: u64, target: f32) -> bool {
    state.learned && state.memory.is_some_and(|memory| recall_at(memory, now) <= target)
}

/// A topic that has been started and is not learned yet.
fn open_topic<'a>(graph: &'a Graph, states: &BTreeMap<String, TopicState>) -> Option<&'a str> {
    let mut best: Option<(&str, u32)> = None;
    for (id, topic) in &graph.topics {
        let state = &states[id];
        if state.learned || state.answers == 0 {
            continue;
        }
        if best.is_none_or(|(_, previous)| state.answers >= previous) {
            best = Some((topic.id.as_str(), state.answers));
        }
    }
    best.map(|(id, _)| id)
}

fn pick_question(questions: &[String], index: u32) -> String {
    questions[(index as usize) % questions.len()].clone()
}

/// The rotation, skipping a question whose success already counts while
/// another question has none.
fn pick_teach(questions: &[String], answers: u32, passed: &[String]) -> String {
    let start = (answers as usize) % questions.len();
    (0..questions.len())
        .map(|offset| &questions[(start + offset) % questions.len()])
        .find(|question| !passed.contains(question))
        .unwrap_or(&questions[start])
        .clone()
}

pub(crate) fn check_target(target: f32) -> Result<(), Error> {
    if (0.5..=0.99).contains(&target) {
        Ok(())
    } else {
        Err(err("retention target must be from 0.5 through 0.99"))
    }
}

fn ensure_acyclic(edges: &BTreeMap<String, Vec<String>>, label: &str) -> Result<(), Error> {
    // 1 is on the current path, 2 is finished.
    let mut color: BTreeMap<&str, u8> = BTreeMap::new();
    for start in edges.keys() {
        let mut stack: Vec<(&str, usize)> = vec![(start.as_str(), 0)];
        if color.contains_key(start.as_str()) {
            continue;
        }
        color.insert(start, 1);
        while let Some((node, next)) = stack.pop() {
            let children = edges.get(node).map(Vec::as_slice).unwrap_or(&[]);
            match children.get(next) {
                Some(child) => {
                    stack.push((node, next + 1));
                    match color.get(child.as_str()) {
                        Some(1) => {
                            return Err(err(format!("{label} graph has a cycle at '{child}'")));
                        }
                        Some(_) => {}
                        None => {
                            color.insert(child, 1);
                            stack.push((child, 0));
                        }
                    }
                }
                None => {
                    color.insert(node, 2);
                }
            }
        }
    }
    Ok(())
}

fn depth_of(id: &str, requires: &BTreeMap<String, Vec<String>>, memo: &mut BTreeMap<String, u32>) -> u32 {
    if let Some(depth) = memo.get(id) {
        return *depth;
    }
    let depth = requires
        .get(id)
        .into_iter()
        .flatten()
        .map(|required| depth_of(required, requires, memo).saturating_add(1))
        .max()
        .unwrap_or(0);
    memo.insert(id.to_string(), depth);
    depth
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adding_an_answer_is_the_same_as_replaying_the_log_with_it() {
        let graph = Graph::new(vec![
            TopicSpec {
                id: "a".into(),
                requires: vec![],
                questions: vec!["a/1".into(), "a/2".into()],
                order: 0,
            },
            TopicSpec {
                id: "b".into(),
                requires: vec!["a".into()],
                questions: vec!["b/1".into()],
                order: 0,
            },
        ])
        .unwrap();
        let ratings = [
            Grade::Good,
            Grade::Again,
            Grade::Good,
            Grade::Hard,
            Grade::Good,
            Grade::Easy,
            Grade::Good,
        ];
        let questions = ["a/1", "a/2", "a/1", "a/2", "a/1", "b/1", "b/1"];
        let log: Vec<Answer> = (0..ratings.len())
            .map(|index| graded(1_000 + 90_000 * index as u64, questions[index], ratings[index]))
            .collect();
        let mut grown = Replay::new(&graph, &[]).unwrap();
        for (count, answer) in log.iter().enumerate() {
            grown.push(&graph, answer).unwrap();
            let fresh = Replay::new(&graph, &log[..=count]).unwrap();
            let now = answer.at + 400 * 86_400;
            assert_eq!(
                grown.progress(&graph, now, 0.9).unwrap(),
                fresh.progress(&graph, now, 0.9).unwrap()
            );
            assert_eq!(
                grown.next_question(&graph, now, 0.9).unwrap(),
                fresh.next_question(&graph, now, 0.9).unwrap()
            );
        }
        // An answer from before the latest one has to be replayed in its place.
        let early = graded(5, "a/1", Grade::Good);
        assert!(grown.push(&graph, &early).is_err());
    }

    const DAY: u64 = 86_400;

    fn topic(id: &str, requires: &[&str], questions: &[&str]) -> TopicSpec {
        TopicSpec {
            id: id.to_string(),
            requires: requires.iter().map(|r| (*r).to_string()).collect(),
            questions: questions.iter().map(|q| (*q).to_string()).collect(),
            order: 0,
        }
    }

    fn rated(question: &str, at: u64, grade: Grade) -> Answer {
        graded(at, question, grade)
    }

    fn pass(question: &str, at: u64) -> Answer {
        rated(question, at, Grade::Good)
    }

    fn fail(question: &str, at: u64) -> Answer {
        rated(question, at, Grade::Again)
    }

    /// Three passes, a second apart, starting at `start`.
    fn learn(question: &str, start: u64) -> Vec<Answer> {
        (0..PASSES).map(|i| pass(question, start + u64::from(i))).collect()
    }

    fn view(graph: &Graph, log: &[Answer], now: u64, id: &str) -> TopicView {
        progress(graph, log, now, 0.9).unwrap().topics[id].clone()
    }

    /// The first moment a learned topic is due.
    fn due_at(graph: &Graph, log: &[Answer], id: &str) -> u64 {
        let last = log.iter().map(|answer| answer.at).max().unwrap_or(0);
        let wait = view(graph, log, last, id).due_in_days.unwrap();
        last + (wait * DAY as f32) as u64 + 600
    }

    #[test]
    fn stays_on_a_topic_until_three_successes_then_changes_topic() {
        let graph = Graph::new(vec![topic("a", &[], &["a-q"]), topic("b", &[], &["b-q"])]).unwrap();
        let mut log = Vec::new();
        for step in 0..3 {
            let chosen = next_question(&graph, &log, 1_000 + step, 0.9).unwrap().unwrap();
            assert_eq!(chosen.task.topic, "a");
            assert_eq!(chosen.task.kind, Kind::Teach);
            assert!(chosen.continuing || step == 0);
            log.push(pass("a-q", 1_000 + step));
        }
        let next = next_question(&graph, &log, 1_003, 0.9).unwrap().unwrap();
        assert_eq!(next.task.topic, "b");
        assert!(!next.continuing);
        assert!(view(&graph, &log, 1_003, "a").learned);
        assert!(!view(&graph, &log, 1_003, "a").due);
        assert!(!view(&graph, &log, 1_003, "b").learned);
    }

    #[test]
    fn a_prerequisite_blocks_the_later_topic() {
        let graph = Graph::new(vec![
            topic("eq", &[], &["eq-q"]),
            topic("two", &["eq"], &["two-q"]),
            topic("both", &["two", "eq"], &["both-q"]),
        ])
        .unwrap();
        let mut log = learn("eq-q", 10);
        assert_eq!(next_question(&graph, &log, 20, 0.9).unwrap().unwrap().task.topic, "two");
        log.extend(learn("two-q", 30));
        assert_eq!(
            next_question(&graph, &log, 40, 0.9).unwrap().unwrap().task.topic,
            "both"
        );
    }

    #[test]
    fn the_memory_is_the_fsrs_state_for_the_same_reviews() {
        let graph = Graph::new(vec![topic("a", &[], &["q"])]).unwrap();
        // One Good, then a Hard two days later, by the library itself.
        let model = FSRS::default();
        let first = model.next_states_with_elapsed_days(None, 0.9, 0.0).unwrap().good.memory;
        let second = model
            .next_states_with_elapsed_days(Some(first), 0.9, 2.0)
            .unwrap()
            .hard
            .memory;
        let log = vec![pass("q", 0), rated("q", 2 * DAY, Grade::Hard)];
        let memory = view(&graph, &log, 2 * DAY, "a").memory.unwrap();
        assert_eq!(memory.stability, second.stability);
        assert_eq!(memory.difficulty, second.difficulty);
        assert_eq!(memory.last, 2 * DAY);
        let recall = view(&graph, &log, 5 * DAY, "a").recall.unwrap();
        assert_eq!(recall, model.current_retrievability(second, 3.0));

        // Every rating, as a first review and as a later one, a few hours or
        // a few months on: one step is the state `next_states` gives.
        for elapsed in [0, DAY / 6, 3 * DAY, 200 * DAY] {
            for start in [None, Some(first), Some(second)] {
                let days = if start.is_some() {
                    elapsed as f32 / DAY as f32
                } else {
                    0.0
                };
                let all = model.next_states_with_elapsed_days(start, 0.9, days).unwrap();
                let expected = [all.again, all.hard, all.good, all.easy];
                for (rating, expected) in [Grade::Again, Grade::Hard, Grade::Good, Grade::Easy]
                    .into_iter()
                    .zip(expected)
                {
                    let before = start.map(|state| Memory {
                        stability: state.stability,
                        difficulty: state.difficulty,
                        stability_fast: state.stability_fast,
                        last: 0,
                    });
                    let after = review(before, rating, if start.is_some() { elapsed } else { 0 }).unwrap();
                    assert_eq!(
                        after.state(),
                        expected.memory,
                        "{rating:?} after {elapsed}s from {start:?}"
                    );
                }
            }
        }
    }

    #[test]
    fn a_single_success_does_not_learn_a_topic() {
        let graph = Graph::new(vec![topic("a", &[], &["q"])]).unwrap();
        let seen = view(&graph, &[pass("q", 5)], 5, "a");
        assert!(!seen.learned);
        assert_eq!(seen.successes, 1);
        // It has a memory from the first answer, and is not due until it is learned.
        assert!(seen.memory.is_some());
        assert!(!view(&graph, &[pass("q", 5)], 400 * DAY, "a").due);
    }

    #[test]
    fn a_learned_topic_comes_due_when_recall_reaches_the_target() {
        let graph = Graph::new(vec![topic("a", &[], &["q"])]).unwrap();
        let log = learn("q", 0);
        let soon = view(&graph, &log, 3_600, "a");
        assert!(soon.learned && !soon.due);
        assert!(soon.due_in_days.unwrap() > 1.0);
        assert!(next_question(&graph, &log, 3_600, 0.9).unwrap().is_none());
        let later = due_at(&graph, &log, "a");
        let seen = view(&graph, &log, later, "a");
        assert!(seen.due);
        assert!(seen.recall.unwrap() <= 0.9);
        assert_eq!(seen.due_in_days, Some(0.0));
        let chosen = next_question(&graph, &log, later, 0.9).unwrap().unwrap();
        assert_eq!(chosen.task.kind, Kind::Review);
        assert_eq!(chosen.task.topic, "a");
        // A lower target waits longer.
        assert!(!progress(&graph, &log, later, 0.8).unwrap().topics["a"].due);
    }

    #[test]
    fn an_early_review_grows_stability_less_than_an_on_time_review() {
        let graph = Graph::new(vec![topic("a", &[], &["q"])]).unwrap();
        let base = learn("q", 0);
        let on_time = due_at(&graph, &base, "a");
        let stability = |at: u64| {
            let mut log = base.clone();
            log.push(pass("q", at));
            view(&graph, &log, at, "a").memory.unwrap().stability
        };
        assert!(stability(on_time) > stability(3_600));
    }

    #[test]
    fn a_harder_rating_leaves_a_weaker_memory() {
        let graph = Graph::new(vec![topic("a", &[], &["q"])]).unwrap();
        let base = learn("q", 0);
        let at = due_at(&graph, &base, "a");
        let after = |rating| {
            let mut log = base.clone();
            log.push(rated("q", at, rating));
            // How long until it is due again is what a rating changes.
            view(&graph, &log, at, "a").due_in_days.unwrap()
        };
        assert!(after(Grade::Again) < after(Grade::Hard));
        assert!(after(Grade::Hard) < after(Grade::Good));
        assert!(after(Grade::Good) < after(Grade::Easy));
    }

    #[test]
    fn nearer_the_target_is_reviewed_before_a_collapsed_topic() {
        let graph = Graph::new(vec![
            topic("fresh", &[], &["fresh-q"]),
            topic("old", &[], &["old-q"]),
            topic("other", &[], &["other-q"]),
        ])
        .unwrap();
        let mut log = learn("old-q", 0);
        log.extend(learn("fresh-q", 60 * DAY));
        let now = due_at(&graph, &log, "fresh");
        log.extend(learn("other-q", now - 100));
        let (fresh, old) = (view(&graph, &log, now, "fresh"), view(&graph, &log, now, "old"));
        assert!(fresh.due && old.due);
        assert!(fresh.recall.unwrap() > old.recall.unwrap());
        assert_eq!(
            next_question(&graph, &log, now, 0.9).unwrap().unwrap().task.topic,
            "fresh"
        );
    }

    #[test]
    fn three_different_questions_learn_the_topic() {
        let graph = Graph::new(vec![topic("a", &[], &["q1", "q2", "q3"])]).unwrap();
        let log = vec![pass("q1", 1), rated("q2", 2, Grade::Hard), rated("q3", 3, Grade::Easy)];
        let seen = view(&graph, &log, 4, "a");
        assert_eq!(seen.successes, 3);
        assert!(seen.learned);
    }

    #[test]
    fn a_miss_takes_back_the_latest_counted_success() {
        let graph = Graph::new(vec![topic("a", &[], &["q1", "q2", "q3"])]).unwrap();
        let mut log = vec![pass("q1", 1), pass("q2", 2), fail("q3", 3)];
        let seen = view(&graph, &log, 4, "a");
        assert_eq!((seen.successes, seen.answers), (1, 3));
        log.extend([pass("q2", 4), pass("q3", 5)]);
        assert!(view(&graph, &log, 6, "a").learned);
        let log = vec![
            fail("q1", 1),
            fail("q2", 2),
            fail("q3", 3),
            pass("q1", 4),
            pass("q2", 5),
        ];
        assert!(!view(&graph, &log, 6, "a").learned);
    }

    #[test]
    fn repeating_one_question_does_not_learn_a_topic_with_others() {
        let graph = Graph::new(vec![topic("a", &[], &["q1", "q2", "q3"])]).unwrap();
        let log = vec![pass("q1", 1), pass("q1", 2), pass("q1", 3), pass("q1", 4)];
        let seen = view(&graph, &log, 5, "a");
        assert_eq!(seen.successes, 1);
        assert!(!seen.learned);
        // The scheduler offers a question that can still count.
        assert_eq!(
            next_question(&graph, &log, 5, 0.9).unwrap().unwrap().task.question,
            "q2"
        );
        // With two questions, a repeat counts once both have a success.
        let graph = Graph::new(vec![topic("a", &[], &["q1", "q2"])]).unwrap();
        let log = vec![pass("q1", 1), pass("q2", 2), pass("q1", 3)];
        assert!(view(&graph, &log, 4, "a").learned);
    }

    #[test]
    fn cycles_are_rejected() {
        assert!(Graph::new(vec![topic("a", &["b"], &["aq"]), topic("b", &["a"], &["bq"])]).is_err());
        assert!(Graph::new(vec![topic("a", &["a"], &["aq"])]).is_err());
    }

    #[test]
    fn the_same_log_always_picks_the_same_question() {
        let graph = Graph::new(vec![topic("a", &[], &["q1", "q2", "q3"])]).unwrap();
        let log = vec![pass("q1", 1)];
        let first = next_question(&graph, &log, 10, 0.9).unwrap();
        assert_eq!(first, next_question(&graph, &log, 10, 0.9).unwrap());
        assert_eq!(first.unwrap().task.question, "q2");
    }

    #[test]
    fn the_same_answers_in_any_order_pick_the_same_topic() {
        let graph = Graph::new(vec![topic("a", &[], &["a-q"]), topic("b", &[], &["b-q"])]).unwrap();
        let mut log = learn("a-q", 0);
        log.extend(learn("b-q", 10));
        let now = due_at(&graph, &log, "b");
        let reversed: Vec<_> = log.iter().rev().cloned().collect();
        let forward = next_question(&graph, &log, now, 0.9).unwrap().unwrap();
        assert_eq!(forward, next_question(&graph, &reversed, now, 0.9).unwrap().unwrap());
        // The latest answer is b, so interleave reviews a.
        assert_eq!(forward.task.topic, "a");
        assert_eq!(forward.task.kind, Kind::Review);
    }

    #[test]
    fn an_answer_reads_and_writes_as_a_result_and_is_graded_from_it() {
        let line: Answer =
            serde_json::from_str(r#"{"id":"x","at":1,"course":"c","question":"a/q","score":0.7,"passed":true}"#)
                .unwrap();
        assert_eq!((line.score, line.passed, line.effort), (0.7, true, None));
        // Optional fields are written only when they are there.
        assert_eq!(
            serde_json::to_string(&line).unwrap(),
            r#"{"id":"x","at":1,"course":"c","question":"a/q","score":0.7,"passed":true}"#
        );
        let full: Answer = serde_json::from_str(
            r#"{"id":"x","at":1,"course":"c","question":"a/q","score":1,"passed":true,"response":"-5","duration":4.5,"effort":"hard","player":"x"}"#,
        )
        .unwrap();
        assert_eq!(full.response.as_deref(), Some("-5"));
        assert_eq!(full.duration, Some(4.5));
        assert!(
            serde_json::from_str::<Answer>(r#"{"id":"x","at":1,"course":"c","question":"a/q","score":1}"#).is_err()
        );
        assert!(
            serde_json::from_str::<Answer>(
                r#"{"id":"x","at":1,"course":"c","question":"a/q","score":1,"passed":true,"effort":"medium"}"#
            )
            .is_err()
        );

        // What this scheduler makes of a result.
        assert_eq!(Grade::of(&line), Grade::Good);
        assert_eq!(Grade::of(&full), Grade::Hard);
        let missed: Answer =
            serde_json::from_str(r#"{"id":"x","at":1,"course":"c","question":"a/q","score":0.9,"passed":false}"#)
                .unwrap();
        assert_eq!(Grade::of(&missed), Grade::Again);
        for grade in [Grade::Again, Grade::Hard, Grade::Good, Grade::Easy] {
            assert_eq!(Grade::of(&graded(1, "a/q", grade)), grade);
        }
        assert!(!Grade::Again.recalled() && Grade::Hard.recalled());
    }

    #[test]
    fn a_faded_prerequisite_still_leaves_the_next_topic_ready() {
        let graph = Graph::new(vec![topic("eq", &[], &["eq-q"]), topic("next", &["eq"], &["next-q"])]).unwrap();
        let log = learn("eq-q", 0);
        let now = due_at(&graph, &log, "eq");
        assert!(view(&graph, &log, now, "eq").due);
        let chosen = next_question(&graph, &log, now, 0.9).unwrap().unwrap();
        assert_eq!(chosen.task.topic, "next");
        assert_eq!(chosen.task.kind, Kind::Teach);
    }

    #[test]
    fn an_unfinished_topic_is_continued_ahead_of_a_due_review() {
        let graph = Graph::new(vec![topic("a", &[], &["a-q"]), topic("b", &[], &["b-q"])]).unwrap();
        let mut log = learn("b-q", 0);
        log.push(pass("a-q", 10));
        let now = due_at(&graph, &learn("b-q", 0), "b");
        let chosen = next_question(&graph, &log, now, 0.9).unwrap().unwrap();
        assert_eq!(chosen.task.topic, "a");
        assert!(chosen.continuing);
        assert!(view(&graph, &log, now, "b").due);
    }

    #[test]
    fn the_retention_target_does_not_change_memory() {
        let graph = Graph::new(vec![topic("a", &[], &["q"])]).unwrap();
        let log = learn("q", 0);
        let low = progress(&graph, &log, 100, 0.5).unwrap();
        let high = progress(&graph, &log, 100, 0.99).unwrap();
        assert_eq!(low.topics["a"].memory, high.topics["a"].memory);
        assert!(progress(&graph, &log, 100, 0.4).is_err());
    }

    #[test]
    fn a_topic_without_questions_and_a_duplicate_question_are_rejected() {
        assert!(Graph::new(vec![topic("a", &[], &[])]).is_err());
        assert!(Graph::new(vec![topic("a", &[], &["q"]), topic("b", &[], &["q"])]).is_err());
    }

    #[test]
    fn the_course_order_decides_between_topics_that_are_equally_ready() {
        let placed = |id: &str, order: usize| TopicSpec {
            order,
            ..topic(id, &[], &[&format!("{id}-q")])
        };
        // By name alone `apples` would come first. The course puts it second.
        let graph = Graph::new(vec![placed("apples", 1), placed("zebras", 0), placed("loose", 2)]).unwrap();
        assert_eq!(
            next_question(&graph, &[], 10, 0.9).unwrap().unwrap().task.topic,
            "zebras"
        );
        // A prerequisite still wins over the order.
        let graph = Graph::new(vec![
            TopicSpec {
                order: 0,
                ..topic("late", &["early"], &["late-q"])
            },
            placed("early", 1),
        ])
        .unwrap();
        assert_eq!(
            next_question(&graph, &[], 10, 0.9).unwrap().unwrap().task.topic,
            "early"
        );
    }
}
