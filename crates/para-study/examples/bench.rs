//! Timings for the parts of the library a learner waits on.
//!
//!   cargo run --release -p para-study --example bench
//!
//! It writes a course of a given size to a temporary folder, with a log of a
//! given length, and times opening it, building its components, and the work
//! behind one answered question.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use para_study::{Reply, Session};
use parameter_compiler::{Addresses, CompiledMdx, build_course};
use parameter_course::{Course, FileKind, validate};

struct Flat;
impl Addresses for Flat {
    fn course(&self, _importer: &str, path: &str, _kind: FileKind) -> String {
        format!("/{path}")
    }
    fn app(&self, _importer: &str, module: &str) -> String {
        format!("/@app/{module}")
    }
}

const COMPONENT: &str = r#"import { useState } from "react"
import { useAttempt } from "parameter"

interface Props { left: string; right: string; options?: string[] }

export default function Widget({ left, right, options = [] }: Props) {
  const [picked, setPicked] = useState<string | null>(null)
  const { submit, done } = useAttempt()
  return (
    <figure>
      <span>{left}</span> = <span>{right}</span>
      {options.map((option) => (
        <button key={option} disabled={done} onClick={() => { setPicked(option); submit({ score: 1 }) }}>
          {option === picked ? <strong>{option}</strong> : option}
        </button>
      ))}
    </figure>
  )
}
"#;

/// A course of `topics` topics in groups of 20, each with three questions
/// and a component of its own, and each requiring the one
/// before it.
fn write_course(root: &Path, topics: usize) {
    let _ = fs::remove_dir_all(root);
    fs::create_dir_all(root).unwrap();
    fs::write(root.join("parameter.toml"), "[course]\ntitle = \"Bench\"\nformat = 7\n").unwrap();
    for index in 0..topics {
        let name = |index: usize| format!("g{:03}/t{index:04}", index / 20);
        let dir = root.join(format!("src/g{:03}/t{index:04}", index / 20));
        fs::create_dir_all(&dir).unwrap();
        let header = if index == 0 {
            String::new()
        } else {
            format!("requires = [\"{0}\"]\n", name(index - 1))
        };
        let lesson = format!(
            "+++\ntitle = \"Topic {index}\"\n{header}+++\n\nimport Widget from \"./Widget\"\n\n# Topic {index}\n\nA paragraph with *emphasis*, `code`, and a [link](https://example.com).\n\n- one\n- two\n- three\n\n<Widget left=\"x + {index}\" right=\"{index}\" />\n"
        );
        fs::write(dir.join("topic.mdx"), lesson).unwrap();
        fs::write(dir.join("Widget.tsx"), COMPONENT).unwrap();
        for question in 1..=3 {
            let text = format!(
                "+++\nkind = \"exact\"\naccept = [\"{question}\"]\n+++\n\nWhat is question {question} of topic {index}?\n"
            );
            let folder = dir.join(format!("0{question}"));
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join("question.mdx"), text).unwrap();
        }
    }
}

/// A log of `attempts` lines, spread over the topics in order and an hour
/// apart, ending an hour before `now`. Every topic is learned in its first
/// three, and every fourth one after that is a miss.
fn write_log(path: &Path, topics: usize, attempts: usize, now: u64) {
    let mut text = String::new();
    let start = now - 3_600 * (attempts as u64 + 1);
    for index in 0..attempts {
        let topic = index % topics;
        let question = (index / topics) % 3 + 1;
        let at = start + 3_600 * index as u64;
        let passed = (index / topics) % 4 != 3;
        let score = u8::from(passed);
        text.push_str(&format!(
            "{{\"at\":{at},\"question\":\"g{:03}/t{topic:04}/0{question}\",\"score\":{score},\"passed\":{passed}}}\n",
            topic / 20
        ));
    }
    fs::write(path, text).unwrap();
}

/// The fastest of a few runs, which is the one least disturbed.
fn time<T>(runs: usize, mut work: impl FnMut() -> T) -> (Duration, T) {
    let mut best: Option<(Duration, T)> = None;
    for _ in 0..runs {
        let start = Instant::now();
        let value = work();
        let took = start.elapsed();
        if best.as_ref().is_none_or(|(fastest, _)| took < *fastest) {
            best = Some((took, value));
        }
    }
    best.unwrap()
}

fn ms(duration: Duration) -> String {
    format!("{:>9.2} ms", duration.as_secs_f64() * 1000.0)
}

fn main() {
    let base: PathBuf = std::env::temp_dir().join(format!("parameter-bench-{}", std::process::id()));
    let now = 2_000_000_000_u64;
    println!(
        "{:>7} {:>8}  {:>12} {:>12} {:>12} {:>12} {:>12} {:>12}",
        "topics", "attempts", "validate", "open", "sources", "build", "step", "answer"
    );
    for (topics, attempts) in [(50, 1_000), (500, 10_000), (500, 100_000), (2_000, 100_000)] {
        let root = base.join(format!("{topics}-{attempts}"));
        write_course(&root, topics);
        let log = root.join("log.jsonl");
        write_log(&log, topics, attempts, now);

        let (validated, report) = time(3, || validate(&root));
        assert!(report.ok(), "{:?}", report.diagnostics.first());
        // Opening is loading the course, then replaying the log against it.
        let (opened, mut session) = time(3, || {
            let course = Course::load(&root).0.unwrap();
            Session::open(course, &log, 0.9).unwrap()
        });
        let (listed, _) = time(3, || session.course().mdx_sources().unwrap());

        // What the MDX compiler makes of a lesson, near enough: its imports kept.
        let compiled: Vec<CompiledMdx> = session
            .course()
            .mdx_sources()
            .unwrap()
            .into_iter()
            .map(|body| CompiledMdx {
                code: if body.path.ends_with("topic.mdx") {
                    "import {jsx as _jsx} from \"react/jsx-runtime\";\nimport Widget from \"./Widget\";\nexport default function MDXContent() { return _jsx(Widget, {}); }\n".to_string()
                } else {
                    "import {jsx as _jsx} from \"react/jsx-runtime\";\nexport default function MDXContent() { return _jsx(\"p\", {}); }\n".to_string()
                },
                path: body.path,
            })
            .collect();
        let (built, result) = time(3, || build_course(session.course(), compiled.clone(), &Flat));
        assert!(result.failures.is_empty(), "{:?}", result.failures.first());

        // A year later, so that there is always something due.
        let now = now + 365 * 86_400;
        // What the page asks for around one question: the step, and the snapshot.
        let (step, shown) = time(5, || {
            let step = session.current_step(now).unwrap();
            session.snapshot(now).unwrap();
            step
        });
        // One answer, then the next step and the snapshot again.
        let question = shown.expect("something is due").question_id;
        let reply = Reply {
            question_id: question,
            revealed: false,
            text: Some("1".into()),
            choice: None,
            score: None,
            response: None,
            duration: None,
        };
        let (answer, _) = time(1, || {
            session.submit_attempt(&reply, now).unwrap();
            session.current_step(now).unwrap();
            session.snapshot(now).unwrap();
        });
        println!(
            "{topics:>7} {attempts:>8}  {} {} {} {} {} {}",
            ms(validated),
            ms(opened),
            ms(listed),
            ms(built),
            ms(step),
            ms(answer)
        );
    }
    let _ = fs::remove_dir_all(&base);
}
