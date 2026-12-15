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

Para studies at the level of the person: every course in your **library** is open at once, and one queue asks from all of them. The first time, the library is empty: add one of the courses that ship with the app, or any folder, with **+** beside Courses in the sidebar. Para opens the whole library each time it starts.

A course with a problem is not added, and one that develops a problem stays in the library, marked, and is not studied until it is fixed. Its tile says Problems, and opening it lists what is wrong and where. [Checking a course](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/course/checking.md) says what each message means.

## Courses and the session

The sidebar has **Search** at its top, then your courses, each with a pie of how much is learned and its milestones beneath it, and **+** beside the heading to add one. Selecting a course opens its page:

- **Where it stands**: learned out of total, and how many learned topics have fallen below their target; then the figures, progress, learned, held, learning, pace, and when you should finish, from the topics you learned in the last two weeks; and, once something is learned, topics learned over time against the course's size, carried forward to that date.
- **Milestones**: some topics, a date, and a target: **learned**, **covered**, or **ready**, which asks that each topic be recalled at least as well as you say on the day, and times reviews in the two weeks before it to make it so. To make one, pick its topics in the list, then **Add to milestone → New milestone…**; a topic brings what it needs and has not learned. Milestones are listed under their course in the sidebar, each on a page of its own with its progress, the pace it needs, whether it is **on track**, **at risk**, or **off track**, and its topics. **Share…** saves one to a file, and **Load a milestone…**, in the course's ⋯ menu, adds one from a file, such as a teacher's. The nearest milestone's topics are taught first.
- **Picking topics**: Cmd-click a row to pick it, Shift-click to pick up to it, `X` to pick the selected one, and **Pick all** on a section, grouped by section. The bar that appears adds them to a milestone, gives them a priority, sets them aside for later, or, on a milestone's page, takes them out of it. Escape clears it.
- **List**: every topic, grouped by **status** (Learning, Up next, Learned, Later), **priority**, **section**, or **milestone**, from **Group by**. Each row shows where the topic stands and its priority. Drag a row to reorder Up next, or `⌥↑` `⌥↓`, locked topics too; grouped by priority, drag it into another priority to give it that one. The order stays as you set it: what a topic needs is taught before it, wherever it is in the list. By section, the list is the course's own tree of nested sections, each folder with how much of it is learned.
- **Map**: what each topic needs, as a graph. Hovering a topic lights what it needs and what it unlocks.

Selecting a topic opens its detail: its retention curve, from its first answer to its next review; its numbers; what it needs and unlocks; its priority, 1 to 4, which orders Up next and holds topics of priority 1 to 3 to a higher retention target, 95%, 93%, and 91%, never below the course's; **Later**, which leaves it out until it is brought back; **I know it**, which asks its questions first, without the lesson, whatever it needs, and makes it learned once they are passed; a note; and **Practise**, which plays that topic alone. **▶ Play** on the page plays only that course. **Course settings…**, in its ⋯ menu, opens a page of its own, kept as you change it, that sets its priority among your courses, which makes it come up more often in Play; how many new topics a day; minutes a day, after which only its reviews come up; and a retention target of its own.

The **session** is the cards, full screen. Escape goes back to the course.

Search, from the sidebar or Cmd or Ctrl with K, finds any topic, milestone, or course, and every command. With nothing typed it lists what can be done where you are. Each command shows its key, so the keys are learned by using it. Choosing a topic opens its course with the topic's detail.

### Where your choices are kept

What you choose for a course, its priorities, order, Later topics, notes, and milestones, is kept in one file for that course, beside your log: `study/` and then the course's source, such as `study/github.com/parameter-org/courses/probability.toml`. It is plain TOML, and [The course view](./course-view.md) describes it.

## A session

A session is a column of cards that scrolls like any page: a lesson, then its question, then the verdict, and the next piece below. A new topic starts with its lesson. A review goes straight to a question.

The app chooses what comes next, from every course, taking turns between them. Within a course it finishes a topic you have started, teaches a new one when its prerequisites are learned, and brings back a learned topic when you are about to forget it. [Scheduling](./scheduling.md) has the rule.

Your order, priorities, Later topics, and milestones change what comes next.

When nothing is left, the session says so, with how many you answered and how many were right, and when the next review is. Enter goes back to the course.

## Keys

| Key | Does |
| --- | --- |
| Enter | Moves on from a lesson or a verdict. Checks a typed answer. |
| 1 to 9 | Picks the option in that place. |
| Tab, then arrows | Moves between the options without picking one. Enter or Space picks the one in focus. |
| Cmd or Ctrl with L | Opens or closes the lesson above a question. |
| Escape, in a session | Goes back to the course. |
| Cmd or Ctrl with K | Opens the command palette. |
| Cmd or Ctrl with comma | Opens Settings. |
| Cmd or Ctrl with 1 to 9 | Goes to that course. |
| `↑` `↓`, `J` `K` | Moves between topics, on a course's page. |
| Enter, Space | Practises the selected topic, or opens its detail. |
| `1` to `4` | Gives the selected topic that priority. |
| `L` | Later, or back. |
| `⇧K` | I know it, or teach it after all. |
| `⌥↑` `⌥↓` | Moves it up or down in Up next. |
| `G`, `V`, `P` | A new milestone, the next view, Play this course. |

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

## Settings

**Settings**, at the foot of the sidebar, has the theme, which follows the device unless you choose Light or Dark; your retention target; where your log, study files, and settings are kept; and every key. Para uses the device's own font, accent colour, and reduced motion.

## Retention

The target is how likely you should be to recall a topic at the moment it comes back. The default is `0.9`. A higher target means more reviews and less forgetting.

Set it in Settings, or in `config.toml` in the app's config folder:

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
