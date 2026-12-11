//! Stress checks for the scheduling graph.
//!
//! Spec tests lock the code to its own rules. These checks look for failures
//! the spec can still hide: order dependence in the representation, a refresh
//! prediction that does not happen, a scale where replay stops being cheap,
//! and a learner whose memory is not the scheduler's formula.

use std::time::Instant;

use para_study::{Attempt, Grade, Graph, Kind, Next, PASSES, TopicSpec, graded, next_question, progress};

fn topic(id: &str, requires: &[&str], questions: &[&str]) -> TopicSpec {
    TopicSpec {
        id: id.into(),
        requires: requires.iter().map(|r| (*r).to_string()).collect(),
        questions: questions.iter().map(|q| (*q).to_string()).collect(),
        order: 0,
    }
}

fn pass(question: &str, t: u64) -> Attempt {
    graded(t, question, Grade::Good)
}

fn master(question: &str, start: u64) -> Vec<Attempt> {
    (0..PASSES).map(|i| pass(question, start + u64::from(i))).collect()
}

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }

    fn unit(&mut self) -> f32 {
        (self.next() % 1_000_000) as f32 / 1_000_000.0
    }
}

/// A learner that is not the scheduler. Successes multiply strength by 1.55.
/// Failures multiply it by 0.6. Unpracticed locked skills succeed 12% of the time.
struct Latent {
    strength: f32,
    last: u64,
    successes: u32,
}

fn true_p(latent: &Latent, now: u64, open: bool) -> f32 {
    if !open {
        return 0.12;
    }
    if latent.successes == 0 {
        return 0.8;
    }
    let elapsed = now.saturating_sub(latent.last) as f32 / 86_400.0;
    (-elapsed / latent.strength).exp().clamp(0.05, 0.99)
}

fn true_update(latent: &mut Latent, now: u64, success: bool) {
    if success {
        latent.successes += 1;
        latent.strength = if latent.strength == 0.0 {
            0.5
        } else {
            latent.strength * 1.55
        };
    } else if latent.strength > 0.0 {
        latent.strength = (latent.strength * 0.6).max(0.2);
    }
    latent.last = now;
}

fn jump_to_next_due(graph: &Graph, log: &[Attempt], now: u64) -> u64 {
    let view = progress(graph, log, now, 0.9).unwrap();
    let wait = view
        .topics
        .values()
        .filter_map(|topic| topic.due_in_days)
        .fold(f32::INFINITY, f32::min);
    if wait.is_finite() {
        now + (wait * 86_400.0) as u64 + 60
    } else {
        now + 3_600
    }
}

#[test]
fn graph_and_log_order_do_not_change_the_next_question() {
    let mut specs = vec![
        topic("b", &["a"], &["b0", "b1"]),
        topic("a", &[], &["a0", "a1"]),
        topic("c", &["a", "b"], &["c0"]),
    ];
    let forward = Graph::new(specs.clone()).unwrap();
    specs.reverse();
    let backward = Graph::new(specs).unwrap();
    let mut log = master("a0", 0);
    log.extend(master("b0", 10));
    log.push(pass("a1", 20));
    let reversed: Vec<_> = log.iter().rev().cloned().collect();
    let now = 20 + 86_400 + 30;
    let left = next_question(&forward, &log, now, 0.9).unwrap();
    let right = next_question(&backward, &reversed, now, 0.9).unwrap();
    assert_eq!(left, right);
    let left_view = progress(&forward, &log, now, 0.9).unwrap();
    let right_view = progress(&backward, &reversed, now, 0.9).unwrap();
    for (id, topic) in &left_view.topics {
        let other = &right_view.topics[id];
        assert_eq!(topic.memory, other.memory);
        assert_eq!(topic.due, other.due);
        assert_eq!(topic.learned, other.learned);
    }
}

#[test]
fn every_teach_has_mastered_prerequisites() {
    let mut rng = Rng(0x5EED_1234_ABC0);
    for _ in 0..25 {
        let n = 6;
        let mut specs = Vec::new();
        let mut requires_of = std::collections::BTreeMap::<String, Vec<String>>::new();
        for i in 0..n {
            let id = format!("n{i}");
            let mut requires = Vec::new();
            if i > 0 && rng.unit() < 0.7 {
                requires.push(format!("n{}", (rng.next() as usize) % i));
            }
            requires_of.insert(id.clone(), requires.clone());
            specs.push(TopicSpec {
                id,
                requires,
                questions: vec![format!("q{i}a"), format!("q{i}b")],
                order: 0,
            });
        }
        let graph = Graph::new(specs).unwrap();
        let mut log = Vec::new();
        let mut now = 1_000_u64;
        for _ in 0..40 {
            let chosen = next_question(&graph, &log, now, 0.9).unwrap();
            let Some(chosen) = chosen else {
                now = jump_to_next_due(&graph, &log, now);
                continue;
            };
            let view = progress(&graph, &log, now, 0.9).unwrap();
            if chosen.task.kind == Kind::Teach {
                assert!(!view.topics[&chosen.task.topic].learned);
                for required in &requires_of[&chosen.task.topic] {
                    assert!(
                        view.topics[required].learned,
                        "{required} was not mastered when {} was taught",
                        chosen.task.topic
                    );
                }
            } else {
                assert!(view.topics[&chosen.task.topic].due);
            }
            log.push(pass(&chosen.task.question, now));
            now += 30;
        }
    }
}

#[test]
fn replaying_a_long_chain_stays_interactive() {
    let n = 600;
    let mut specs = Vec::with_capacity(n);
    for i in 0..n {
        let id = format!("c{i:04}");
        let requires = if i == 0 { vec![] } else { vec![format!("c{:04}", i - 1)] };
        specs.push(TopicSpec {
            id: id.clone(),
            requires,
            questions: vec![format!("q{i:04}")],
            order: 0,
        });
    }
    let graph = Graph::new(specs).unwrap();
    let mut log = Vec::new();
    let mut t = 0_u64;
    for i in 0..n {
        for _ in 0..PASSES {
            log.push(pass(&format!("q{i:04}"), t));
            t += 1;
        }
    }
    let now = t + 400 * 86_400;
    let started = Instant::now();
    let view = progress(&graph, &log, now, 0.9).unwrap();
    let chosen = next_question(&graph, &log, now, 0.9).unwrap();
    let elapsed = started.elapsed();
    eprintln!(
        "chain: topics={n} attempts={} progress+next_question={elapsed:?}",
        log.len()
    );
    assert_eq!(view.topics.len(), n);
    assert!(chosen.is_some());
    assert!(
        elapsed.as_millis() < 1_500,
        "progress+next_question on {n} topics and {} attempts took {elapsed:?}",
        log.len()
    );
}

#[test]
fn a_mixed_question_pool_can_master_a_skill_it_never_tested() {
    // q0, q1, q2 probe latent A. q3 probes latent B. The scheduler treats them
    // as one topic, so three successes on A write a memory for both.
    let graph = Graph::new(vec![topic("skill", &[], &["q0", "q1", "q2", "q3"])]).unwrap();
    let mut log = Vec::new();
    let mut now = 10_u64;
    let mut latent_a = Latent {
        strength: 0.0,
        last: 0,
        successes: 0,
    };
    let mut latent_b = Latent {
        strength: 0.0,
        last: 0,
        successes: 0,
    };
    loop {
        let chosen = next_question(&graph, &log, now, 0.9).unwrap().unwrap();
        assert_eq!(chosen.task.kind, Kind::Teach);
        let latent = if chosen.task.question == "q3" {
            &mut latent_b
        } else {
            &mut latent_a
        };
        true_update(latent, now, true);
        log.push(pass(&chosen.task.question, now));
        now += 1;
        if progress(&graph, &log, now, 0.9).unwrap().topics["skill"].learned {
            break;
        }
    }
    let claimed = progress(&graph, &log, now, 0.9).unwrap().topics["skill"]
        .recall
        .unwrap();
    let asked: Vec<_> = log.iter().map(|attempt| attempt.question.as_str()).collect();
    assert_eq!(asked, ["q0", "q1", "q2"]);
    // An untaught latent stays at the guess rate. The scheduler's memory says the
    // topic was just mastered.
    let probe_b = 0.12;
    assert!(claimed > 0.95, "claimed recall {claimed}");
    assert_eq!(latent_b.successes, 0);
    assert!(latent_a.successes >= PASSES);
    assert!(claimed - probe_b > 0.7, "claimed {claimed} vs held-out {probe_b}");
}

#[test]
fn our_schedule_reviews_a_foreign_learner_late() {
    let graph = Graph::new(vec![topic("a", &[], &["a0", "a1"]), topic("b", &["a"], &["b0", "b1"])]).unwrap();
    let mut true_p_at_review = Vec::new();
    let mut our_p_at_review = Vec::new();
    let mut hits = 0_u32;
    for seed in 1..21 {
        let mut rng = Rng(0xA11C_E000 + seed);
        let mut log = Vec::new();
        let mut now = 0_u64;
        let mut latent = [
            Latent {
                strength: 0.0,
                last: 0,
                successes: 0,
            },
            Latent {
                strength: 0.0,
                last: 0,
                successes: 0,
            },
        ];
        let mut reviews = 0_u32;
        for _ in 0..500 {
            if reviews >= 12 {
                break;
            }
            let Some(chosen) = next_question(&graph, &log, now, 0.9).unwrap() else {
                now = jump_to_next_due(&graph, &log, now);
                continue;
            };
            let index = if chosen.task.topic == "a" { 0 } else { 1 };
            let open = index == 0 || latent[0].successes >= PASSES;
            let p_true = true_p(&latent[index], now, open);
            let our = progress(&graph, &log, now, 0.9).unwrap().topics[&chosen.task.topic]
                .recall
                .unwrap_or(0.0);
            let success = rng.unit() < p_true;
            if chosen.task.kind == Kind::Review {
                true_p_at_review.push(p_true);
                our_p_at_review.push(our);
                reviews += 1;
                if success {
                    hits += 1;
                }
            }
            true_update(&mut latent[index], now, success);
            log.push(graded(
                now,
                chosen.task.question.clone(),
                if success { Grade::Good } else { Grade::Again },
            ));
            now += 45;
        }
    }
    let n = true_p_at_review.len() as f32;
    let mean_true = true_p_at_review.iter().sum::<f32>() / n;
    let mean_ours = our_p_at_review.iter().sum::<f32>() / n;
    let hit_rate = hits as f32 / n;
    eprintln!(
        "foreign learner: reviews={n} mean true p={mean_true:.3} mean our p={mean_ours:.3} hit rate={hit_rate:.3}"
    );
    assert!(n >= 100.0, "only {n} reviews were observed");
    // The foreign learner is reviewed when our curve says ~0.9. Their own
    // memory is weaker, so the hit rate falls below the target. That gap is
    // the calibration failure of these constants against this learner.
    assert!(
        mean_ours > 0.8,
        "reviews were not administered near our target: {mean_ours}"
    );
    assert!(
        hit_rate < 0.85,
        "expected the foreign learner to miss the 0.9 target, hit rate {hit_rate}, true p {mean_true}, our p {mean_ours}"
    );
}

#[test]
fn a_false_order_is_invisible_until_a_probe_bypasses_the_gate() {
    // `late` is alphabetically first and, in the flat graph, legally teachable.
    // The true student cannot do it until `early` has three real successes.
    // The requires graph never presents `late` early, so it records no
    // counterexample. The flat graph records the failures.
    // `a_late` sorts ahead of `z_early`, so a graph with no requires edge
    // teaches the dependent first and then blocks on it.
    let gated = Graph::new(vec![
        topic("z_early", &[], &["early-q"]),
        topic("a_late", &["z_early"], &["late-q"]),
    ])
    .unwrap();
    let flat = Graph::new(vec![
        topic("z_early", &[], &["early-q"]),
        topic("a_late", &[], &["late-q"]),
    ])
    .unwrap();
    let gated_failures = failures_before_both_latents(&gated, 0x6100);
    let flat_failures = failures_before_both_latents(&flat, 0x6100);
    eprintln!("requires gate: gated={gated_failures:?} flat={flat_failures:?}");
    assert_eq!(gated_failures.late_attempts_before_early_memory, 0);
    assert!(
        flat_failures.late_attempts_before_early_memory > 8,
        "flat graph did not expose the missing prerequisite: {flat_failures:?}"
    );
    assert!(flat_failures.failures > gated_failures.failures);
}

#[derive(Debug)]
struct GateRun {
    failures: u32,
    late_attempts_before_early_memory: u32,
}

fn failures_before_both_latents(graph: &Graph, seed: u64) -> GateRun {
    let mut rng = Rng(seed);
    let mut log = Vec::new();
    let mut now = 0_u64;
    let mut early = Latent {
        strength: 0.0,
        last: 0,
        successes: 0,
    };
    let mut late = Latent {
        strength: 0.0,
        last: 0,
        successes: 0,
    };
    let mut failures = 0_u32;
    let mut late_attempts_before_early_memory = 0_u32;
    let mut early_has_memory = false;
    for _ in 0..80 {
        if early.successes >= PASSES && late.successes >= PASSES {
            break;
        }
        let Some(chosen) = next_question(graph, &log, now, 0.9).unwrap() else {
            now = jump_to_next_due(graph, &log, now);
            continue;
        };
        let is_late = chosen.task.topic == "a_late";
        if is_late && !early_has_memory {
            late_attempts_before_early_memory += 1;
        }
        let open = !is_late || early.successes >= PASSES;
        let latent = if is_late { &mut late } else { &mut early };
        let success = rng.unit() < true_p(latent, now, open);
        if !success {
            failures += 1;
        }
        true_update(latent, now, success);
        if !is_late && early.successes >= PASSES {
            early_has_memory = true;
        }
        log.push(graded(
            now,
            chosen.task.question,
            if success { Grade::Good } else { Grade::Again },
        ));
        now += 20;
        if progress(graph, &log, now, 0.9).unwrap().topics["z_early"].learned {
            early_has_memory = true;
        }
    }
    GateRun {
        failures,
        late_attempts_before_early_memory,
    }
}

#[test]
fn the_same_next_question_twice_is_the_same_value() {
    let graph = Graph::new(vec![topic("a", &[], &["a0", "a1"]), topic("b", &[], &["b0"])]).unwrap();
    let log = vec![pass("a0", 1), pass("b0", 2)];
    let first: Option<Next> = next_question(&graph, &log, 50, 0.9).unwrap();
    let second = next_question(&graph, &log, 50, 0.9).unwrap();
    assert_eq!(first, second);
}
