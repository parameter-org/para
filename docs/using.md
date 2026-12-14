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

The app starts by asking for a course: one of the two that ship with it, or any folder, with **Open a course folder…**. It remembers the last one and opens it next time. **Change course**, at the foot of the rail, goes back to the list.

A course with a problem does not open. The app lists what is wrong and where. [Checking a course](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/course/checking.md) says what each message means.

## The places

A course opens on **Today**. The rail on the left moves between six places, and so do Cmd or Ctrl with 1 to 6.

| Place | What it is for |
| --- | --- |
| Today | The plan you study by, how many reviews are due and new topics ready, today's answers and time, and the start of a session. Enter starts it. |
| Study | The session itself. **← Today** goes back. |
| Queue | Everything the app would ask next, in order, and what is set aside. Each topic can be asked next, given priority, skipped until tomorrow, or suspended. |
| Topics | Every topic, grouped by its folder, with where it stands and its chance of recall. Filter by label, search by name, practise one topic on its own, or change where it is in the queue. |
| Plans | What to study, as files: the whole course, the course's own plans, and yours. Choose one, or write a new one from a choice of topics. [Plans](./plans.md) is the file format. |
| Stats | Time studied, answers and how many were right, recall after a gap, days studied, reviews coming due, and the weakest topics, over 7, 30, or 90 days. Every number is worked out from the log. |

## A session

A session is a column of cards that scrolls like any page: a lesson, then its question, then the verdict, and the next piece below. A new topic starts with its lesson. A review goes straight to a question.

The app chooses what comes next. It finishes a topic you have started, teaches a new one when its prerequisites are learned, and brings back a learned topic when you are about to forget it. [Scheduling](./scheduling.md) has the rule.

A plan changes what comes next: only its topics, or practice of every question in it whatever is due. So do the actions on the Queue and Topics screens. [Plans](./plans.md) says how.

When nothing is ready to teach and nothing is due, the session is empty. Come back later.

## Keys

| Key | Does |
| --- | --- |
| Enter | Moves on from a lesson or a verdict. Checks a typed answer. |
| 1 to 9 | Picks the option in that place. |
| Tab, then arrows | Moves between the options without picking one. Enter or Space picks the one in focus. |
| Cmd or Ctrl with L | Opens or closes the lesson above a question. |
| Cmd or Ctrl with 1 to 6 | Moves to a place on the rail. |
| Enter, on Today | Starts a session. |

Arrow keys, Space, and the trackpad scroll, as they do on any page. A component in a course can take keys for itself while its card is the current one.

## How an answer is judged

Every answer gets a score from 0 to 1 and passes or not, against a mark the course's author set for that question.

- **A typed answer or a choice** is marked for you: right or wrong. The verdict says Correct or Missed, and a miss shows the right answer: the option that was right is marked, or the answer is written below.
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

Progress is your [log](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/log.md): every answer you have given and every lesson you were shown, in every course, in one folder that every Parameter player on this computer shares. It is not in the course folder, so deleting or replacing a course folder does not touch it, and another player picks up where Para left off.

| System | Log folder | `config.toml` |
| --- | --- | --- |
| macOS | `~/Library/Application Support/Parameter/log/` | `~/Library/Application Support/Parameter/` |
| Linux | `~/.local/share/parameter/log/` | `~/.config/parameter/` |
| Windows | `%LOCALAPPDATA%\Parameter\log\` | `%APPDATA%\Parameter\` |

Each time Para starts, it writes a file of its own there, so two windows, or Para and another player, never write to the same file. Every player reads all of them.

**To keep your progress on several computers,** put the log in a folder a sync tool keeps, and say so in `config.toml`, in the folder the table gives:

```toml
log = "~/Dropbox/parameter/log"
```

Move the files that are already there into the new folder. A sync tool only ever copies files, since no two computers write the same file, so nothing is lost when two computers were used while apart.

**To back it up,** copy the folder. The files are plain text, one answer to a line. Para keeps the course that was open last in its own data folder, `org.parameter.para`, as `state.toml`.
