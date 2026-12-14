---
title: Plans
description: Study plans as files - what a plan says, where plans are kept, how one picks topics and questions, and how it changes what the scheduler asks.
---

A plan says what to study: some topics or questions of a course, on the schedule or as practice, by a date. It is a TOML file, so a plan can be written by hand, by a script, or by a course's author, and kept with the course. Para reads the file again each time it uses it.

Plans are Para's for now. Once their shape settles they are a candidate for the Parameter specification, and this page is the draft.

## Where plans are

| Folder | Whose | Listed in Para as |
| --- | --- | --- |
| `plans/` in the course folder, beside `parameter.toml` | The course's author: an exam review, a unit, a quick path through | From the course |
| `plans/` in Para's data folder (**Open the plans folder** on the Plans screen) | The learner's own | Yours |

A learner's plan with a `course` key is listed only for that course. One without it is listed for every course, and matches what it can.

A course's plan is for that course alone: studying by it asks nothing from the other courses. Practising one topic from the Topics screen is a plan too, made on the spot, for that topic's course. It has no file.

Without a plan, Para asks from every course in the library.

## A plan

```toml
title = "Unit test: launch and range"
description = "Every question on how a projectile moves and how far it goes."
mode = "practice"
topics = ["launch", "range"]
exclude = ["range/best-angle"]
prefer = ["range"]
until = "2026-12-19"
```

| Key | Value | Default |
| --- | --- | --- |
| `title` | What the plan is called. Required. | |
| `description` | A sentence about it. | none |
| `course` | The course it is for, by its source. A learner's plan without it is for every course: its patterns are matched in each, and a course they match nothing in adds nothing. | every course |
| `mode` | `"schedule"`: due reviews, then new topics, as [Scheduling](./scheduling.md) says, within the plan. `"practice"`: every question in play, due or not, the one asked longest ago first. | `"schedule"` |
| `topics` | Topic names, or patterns of them, in play. | every topic |
| `questions` | Question names, or patterns, in play. Only their topics are then in play. | every question of the topics in play |
| `exclude` | Topic or question names, or patterns, left out. | none |
| `prefer` | Topics whose questions come before the others', within due reviews and within new topics. | none |
| `new-per-day` | How many topics may be started in a day in each course, on the schedule. A day starts at 4 a.m. | no limit |
| `until` | The date the plan is for, `YYYY-MM-DD`. Today shows how many days are left. | none |

Any other key is an error, and so is a `mode` that is neither of the two. The Plans screen lists a plan with an error, says what is wrong, and does not let it be chosen.

### Names and patterns

A name is a topic's or a question's name as the course has it: `range`, `range/hit-the-target`, `fractions/fractions-3/square`. In a pattern, `*` stands for any run of characters, slashes included:

| Pattern | Matches |
| --- | --- |
| `range` | the topic `range` |
| `fractions/*` | every topic in the `fractions` folder |
| `*/square` | every question named `square`, in any topic |
| `*` | everything |

A pattern that matches nothing is not an error: a plan can be shared between courses. The Plans screen notes it under the plan.

## What a plan changes

A plan only changes what the scheduler asks next. It writes nothing to the log, and every answer is logged and counts toward memory as any answer does. Practice of a learned topic is an early review: FSRS gives an answer soon after the last one little weight, so practice before an exam does not push the next review far away.

A plan never teaches a topic before the topics it requires. A locked topic in a plan waits until what it requires is learned, in practice too.

Beside a plan, the learner can change the queue by hand, on the Queue and Topics screens. These are kept in Para's `study.toml`, by course, with the plan studied by, and not in any plan:

| Action | Effect | Lasts |
| --- | --- | --- |
| Next | The topic is asked next, even when it is not due | until it is answered, or the app closes |
| Priority | The topic's questions come first, as `prefer` does | until it is turned off |
| Skip today | The topic is left out | until 4 a.m. tomorrow |
| Suspend | The topic is left out | until it is brought back |
