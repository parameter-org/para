---
title: App
description: What the desktop app does - loading a course, studying it, the commands between the page and the process - and how long each takes.
---

This page is for someone working on the app. [Using the app](./using.md) is the page for someone studying with it.

Para is a player of Parameter courses. It loads a course with Parameter's `parameter-course`, builds it with `parameter-compiler`, reads the learner's log with `parameter-log`, and studies it with its own scheduler, `para-study`. It is two halves of its own. The **process** is Rust, in `src-tauri`. It holds the open course. The **page** is React, in `src`. It shows cards and compiles MDX. They talk through the commands below.

```
course folder ──▶ parameter-course ──┐
                  load and check,     │
                  parameter-compiler  ├─▶ process (src-tauri) ◀── commands, course:// ──▶ page (src)
the log ──────▶ para-study ─────────┘   holds the open course                           shows cards,
                  replay, choose, grade                                                   compiles MDX
```

## Opening a course

`open_example` opens a course that ships with the app, `open_course` opens a folder the person chose, and `reopen_course` opens the one that was open last.

1. `Course::load`, from the course side, reads the folder in [one pass](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/course/checking.md) and returns everything it found. With an error, the course does not open. The same lines are printed to the process's stderr.
2. `Session::open`, from the study side, takes that course, the [retention target](./using.md#retention), and the learner's [log](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/log.md), read and merged, and replays the log once.
3. The page asks for the build with `course_build`. `parameter-compiler` compiles every lesson, prompt, and component and links every import, off the main thread, as [Builder](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/course/builder.md) describes. A file that does not build is an error like any other.

After that the course is held in memory: its files read, its graph built, its log replayed, and every module built. The course folder is not read again for a step or an answer, and the log is not replayed again.

The page shows one course for as long as it lives. Choosing another course opens it and reloads the page, so no module of the course before it is still loaded.

Neither crate chooses where the log is or what the target is. Both are arguments. The process finds the log with `parameter_log::Home`, which every player shares, and the target in `src-tauri/src/settings.rs`.

## A step

`current_step` asks the [scheduler](./scheduling.md#the-next-question) for the next question, with the system time in unix seconds as the clock. The step holds:

- the kind, `teach` or `review`
- the topic, its title, and whether it has a lesson and whether to show it first
- the course paths of the lesson's file and the prompt's file. The page loads both by path, so no source is sent.
- the question path
- how the question is answered: `choice`, with each option's text for picking one by its key, `input`, or `custom`. The prompt draws the question itself: a question's file imports `Choice`, `Option`, and `Input` from the `parameter` module, which Para implements in `src/elements.tsx`, and they draw where the course wrote them. The answer key stays in the process until a reveal or a graded answer.
- the successes so far, the answers so far, and how many successes a topic needs

## Grading

`submit_answer` takes a reply for the question the scheduler just returned. A reply for any other question is an error. The reply carries the question path, whether this is a reveal, optional text, an optional choice, an optional score and response, and how many seconds have passed since the question became the current card.

A reveal appends nothing. Its outcome says nothing was logged and returns the right answer. The page does not offer a reveal on a `custom` question, where the component holds its own answer.

Otherwise the question's own check grades the reply, with `Check::grade` from `parameter-course`, against the question's pass mark. What each kind of check gives is the course format's: [Results and grading](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/course.md#6-results-and-grading). What is the app's own is how a reply arrives:

- `input` and `choice` replies carry the text, or the place of the option picked, from 0. A score sent with them is ignored. The process grades from the file, never from the `correct` or `answer` the page could read.
- `custom` replies carry the score and response the component submitted. The page sends only the first report from the question on screen.

The page never asks the learner how hard an answer felt, so it writes no `effort`.

A graded reply adds one answer to the log, as [the log's specification](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/log.md) describes: to this session's own file, flushed to disk. Leaving a lesson card adds a lesson, with how long it was on screen, through `record_lesson`. Each line carries the course's version and a hash of the file that was shown, both found once when the course is opened, so the line names exactly what the learner saw. The version of a course that ships with the app is the Parameter commit it was copied from, which `npm run sync` writes in `examples/VERSION`; of any other course, the commit its checkout is at. The session adds it to the replay it holds. Before each step and snapshot, the session catches up on answers other players added, reading only what is new, and replays only when this course's answers changed. The outcome sent back to the page says whether a line was written, the score and whether it passed, whether a typed answer or a choice was correct, and the right answer, which the page shows beside a wrong one.

## The commands

| Command | Does |
| --- | --- |
| `list_examples` | The courses that ship with the app. |
| `library_open` | Opens and builds every course of the library, and says what was found in each. |
| `library_add`, `library_add_example`, `library_remove` | Adds a course from a folder or one that ships with the app, or takes one out. |
| `library_snapshots` | Each course's title and a [label](./using.md#topic-labels) for each topic. |
| `current_step`, `submit_answer` | The person's next step, from whichever course, and a reply to it, which names its course. |
| `record_lesson` | A lesson the learner has left, its course, and how long it was shown. |
| `queue_view` | The person's queue across every course, under the rules in force, what is set aside, and the plan studied by. |
| `plan_list`, `use_plan`, `save_plan`, `plans_folder` | Every plan, choosing one, writing a new one of the learner's, and where theirs are kept. [Plans](./plans.md). |
| `topic_action` | Asks a topic of a course next, gives it priority, skips it until tomorrow, or suspends it, and the reverse of each. |
| `study_stats` | The learner's numbers for each course over a number of days, from the log. |
| `smoke_enabled`, `smoke_report`, `smoke_conformance_course` | The self-check below: whether to run it, and what it saw. They do anything only in a development build started by `npm run check:app`. |

The types of everything that crosses this boundary are written once, in Rust. `cargo test` writes the matching TypeScript into `src/bindings`. The JSON uses camelCase names. The log file does not.

Course files reach the page over the `course://` scheme, and not through a command. [Builder](#serving) describes it.

## The library and the person's queue

Para studies at the level of the person. The process holds every course of the library open at once, a `Library` in `src-tauri/src/commands.rs`, each with its own session and its built modules, and an id from its source, under which its files are served: `course://localhost/<id>/<path>`. The builder writes every import of a course under the same id, so two courses never share an address, and the page keeps each body by its address. Adding or removing a course reloads the page.

Before every step, answer, and queue, `src-tauri/src/study.rs` sets each course's rules: what the plan studied by asks of that course, read from its file, or nothing when the course is not in the plan; then the learner's priorities, suspended and skipped topics for it from `study.toml`; the topic asked next; and when the learner's day began, at 4 a.m. local time. Each course's scheduler lists its queue by its rules. The person's queue merges them: pinned topics, then started topics, then due reviews and practice, then new topics, and within each the courses take turns, in the library's order. Practice takes the question asked longest ago, from whichever course. The person's next question is the head of one course's queue, so that course's session checks the reply as it always has, and the course and topic answered last are passed over when another course can come first.

`src/Shell.tsx` is the app around the courses: the sidebar, `src/views/Sidebar.tsx`, beside a course's page, `src/views/Course.tsx`, or the session. The page's charts are `src/views/charts.tsx`, and the progress they show is worked out in `src/views/progress.ts`, which is tested. The command palette is `src/views/Palette.tsx`. A course's study file is read and written in `src-tauri/src/study.rs`, and parsed in `crates/para-study/src/study_file.rs`.

## The session screen

The page is a column of cards in `src/Session.tsx`. The keys it keeps for itself are listed on [Using the app](./using.md#keys).

A link never moves the window away from the app. `src/links.ts` catches every click on one, whether Markdown or a component drew it, and opens a web address in the browser.

A component in a lesson or a question is part of the page. It gets the pointer and the trackpad on its own elements with nothing in between. For the keyboard it calls `useKeys`, and gets each key press before the app's shortcuts while its card is the current one, and takes one with `event.preventDefault()`. A key with Cmd or Ctrl held, and typing in a text field, are never passed on.

## How long things take

`cargo run --release -p para-study --example bench` writes courses and logs of several sizes and times the parts a learner waits on. On 2026-12-02, on an Apple M-series laptop:

| Topics | Answers | Open the course | Build components | Next step | Answer and next step |
| --- | --- | --- | --- | --- | --- |
| 50 | 1,000 | 6 ms | 1 ms | 0.05 ms | 6 ms |
| 500 | 10,000 | 58 ms | 11 ms | 0.5 ms | 19 ms |
| 500 | 100,000 | 99 ms | 11 ms | 0.5 ms | 28 ms |
| 2,000 | 100,000 | 304 ms | 46 ms | 2 ms | 22 ms |

Opening is reading every file of the course, then one replay. An answer is almost all the write to disk: the line is flushed before the answer counts, and that time varies from run to run.

The table leaves out compiling MDX, which the process does when it builds the course. `npm run check:app` prints how long the real window took to reach the first card. For the Intervals example in a development build that is about 80 ms.

## Checking the app

`npm run check:app` starts the real app with an empty library, adds an example course, goes from the first lesson to the first question, answers it, and moves on. It goes back to the course's page, gives a topic priority from its detail, makes and deletes a milestone, draws each view, practises a topic from its detail, and finds a command in the palette. It also checks that a course's stylesheet reaches the page and that a link to a file does not move the window. Then it opens Parameter's player conformance course, renders each of its lessons, and fails if any of their checks of the player specification does not pass. Then it exits with what it saw and how long the first card took. It is the check that the chooser, the page, the course scheme, and the session work together. It keeps its progress in a temporary folder, and it is only in a development build. The script is `src/smoke.ts`.

## Serving

The process answers one scheme, `course://localhost/<path>`, where the path is a file of the open course.

| Asked for | Answered with |
| --- | --- |
| an `.mdx` file, a component, a stylesheet, or a JSON file | the module built for it |
| an image, a sound, or a video | the file. A request for a range of bytes reads only that range from disk, at most a megabyte at a time, which is how a player seeks and why a long video is never held in memory whole. |
| a media file with `?module` | a module that exports the file's address |
| `@app/react`, `@app/parameter`, `@app/react/jsx-runtime` | a module that exports what the page has under that name |

A path that leaves the course, or enters a hidden folder, is refused. The scheme serves the open course only, so course code can load its own files and nothing else on the machine.

A course's modules import `react` by name and get the page's copy. A course does not carry its own React, and a component from a course can use state and effects alongside Para's.

## Showing a body

When a lesson or a prompt comes up, the page imports its module, which gives a React component, and renders it inside the card, wrapped in two things:

- the question, so that a component calling `useQuestion()` gets an `answer` that answers the question on screen, or one that does nothing when the body is a lesson
- an error boundary, so that a component that throws shows a message on its own card and the session goes on

A Markdown image, `![…](scale.svg)`, is not an import. The page turns its address into the file's address on the course scheme, from the file the image is written in. A sound or a video is imported, and the author writes the `<audio>` or `<video>` tag.
