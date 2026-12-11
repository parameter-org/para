---
title: Using Para
description: Choosing a course, the keys, what the topic labels mean, where progress is kept, and how to set the retention target.
---

## Start it

From the root of this repository:

```
npm install
npm run tauri dev
```

The app starts by asking for a course: one of the two that ship with it, or any folder, with **Open a course folder…**. It remembers the last one and opens it next time. **Courses** goes back to the list.

A course with a problem does not open. The app lists what is wrong and where. [Checking a course](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/course/checking.md) says what each message means.

## A session

A session is a column of cards that scrolls like any page: a lesson, then its question, then the verdict, and the next piece below. A new topic starts with its lesson. A review goes straight to a question.

The app chooses what comes next. It finishes a topic you have started, teaches a new one when its prerequisites are learned, and brings back a learned topic when you are about to forget it. [Scheduling](./scheduling.md) has the rule.

When nothing is ready to teach and nothing is due, the session is empty. Come back later.

## Keys

| Key | Does |
| --- | --- |
| Enter | Moves on from a lesson or a verdict. Checks a typed answer. |
| 1 to 9 | Picks the choice in that place. A choice that is one letter, such as `G`, also answers to that letter. |
| 1, 2, 3 | Judges your own answer against the criterion: missed it, partly, got it. |
| Cmd or Ctrl with Enter | Submits a written answer you will judge yourself, where Enter alone starts a new line. |
| Cmd or Ctrl with L | Opens or closes the lesson above a question. |

Arrow keys, Space, and the trackpad scroll, as they do on any page. A component in a course can take keys for itself while its card is the current one.

## How an answer is judged

Every answer gets a score from 0 to 1 and passes or not, against a mark the course's author set for that question.

- **A typed answer or a choice** is marked for you: right or wrong. The verdict says Correct or Missed.
- **A question you judge yourself** shows the criterion after you answer. You say how much of it your answer meets: missed it, partly, or got it. Whether partly is enough to pass is the author's choice for that question.
- **A question with a component**, such as a listening question or a simulation, scores itself, and may give partial credit. The verdict shows the score when it is not simply right or wrong, such as "Passed, 75%".

The app also notes how long each answer took. It does not ask how hard an answer felt. A component may report that itself.

## Topic labels

| Label | Meaning |
| --- | --- |
| `locked` | Not started, and something it requires is not learned. |
| `new` | Not started, and ready to be taught. |
| `learning` | Started, and not learned yet. A topic is learned after three right answers. |
| `retained` | Learned, and not due. |
| `due` | Learned, and your chance of recalling it has fallen to the target. |

A label is worked out for display each time. It is not stored.

## Retention

The target is how likely you should be to recall a topic at the moment it comes back. The default is `0.9`. A higher target means more reviews and less forgetting.

Set your own in `config.toml` in the app's config folder:

```toml
retention = 0.9
```

| System | Config folder |
| --- | --- |
| macOS | `~/Library/Application Support/org.parameter.para/` |
| Linux | `~/.config/org.parameter.para/` |
| Windows | `%APPDATA%\org.parameter.para\` |

The target must be from `0.5` through `0.99`. `retention` is the only key. A missing file leaves the default. A file with another key, or a target outside the range, stops a course from opening, and the app says why.

The target belongs to you, not to a course. Changing it changes when a topic is due and nothing about what you remember, so it can be changed at any time.

## Where progress is kept

Progress is one file per course, `attempts.jsonl`, in the app's data folder and not in the course folder. Deleting or replacing a course folder does not touch it.

| System | Data folder |
| --- | --- |
| macOS | `~/Library/Application Support/org.parameter.para/` |
| Linux | `~/.local/share/org.parameter.para/` |
| Windows | `%APPDATA%\org.parameter.para\` |

Inside it:

| Path | Holds |
| --- | --- |
| `progress/courses/<source>/attempts.jsonl` | Progress for a course, under its [source](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/course-format.md#where-a-course-comes-from): `progress/courses/github.com/someone/music/intervals/` for a course from a repository, and `progress/courses/local/...` for one that is only a folder. A course from a repository keeps its progress wherever its checkout is. The courses that ship with the app come from `github.com/parameter-org/parameter/examples`. |
| `state.toml` | The course that was open last. |

To start a course over, close the app and delete that course's `attempts.jsonl`. To move progress to another machine, copy it. To back it up, copy it. The file is plain text, described on [Attempt log](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/attempt-log.md).
