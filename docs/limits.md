---
title: Limits and what is next
description: What Para does not do, in one list, with what each would take.
---

Everything on this page is not built in Para. Other pages link here instead of saying "not yet" themselves. What the Parameter standard and its tools do not do is on [Parameter's own list](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/limits.md).

## Scheduling

| Not built | What there is now | What it would take |
| --- | --- | --- |
| **Fitting FSRS to the learner** | FSRS's default parameters, an average over many people. A stress test shows a learner who differs from them is [reviewed late](./scheduling.md#what-the-scheduler-cannot-see). | Running the FSRS optimizer over the log, which is already in the form it reads, and keeping the result beside the log. |
| **A probe that does not write an answer** | Every line in the log updates a memory. A locked topic is never shown, so a `requires` edge that is not needed cannot be found from the log. | A rated record that is kept apart from the log, so an edge can be tested without teaching the topic. |
| **Review credit between topics** | A topic is reviewed by its own questions only, however much later topics use it. | A player working it out from `requires`, or an edge that says a topic exercises another. Format 5 had `practice` edges, dropped because they made courses harder to write. |
| **Using all of a result** | This scheduler grades a result by whether it passed, and by effort when a log line has it. The score beyond passing and the duration are kept in the log and not used. A `choice` question that can be guessed counts as much as a typed answer. | Grading from the score and the duration, discounting a guessable question, and checking against learners' logs that it predicts recall better. |
| **Asking the learner how hard an answer felt** | The app never asks, so its log has no `effort`, and a passed answer is always Good. A question cannot report effort: it is the player's to ask. | An optional Hard and Easy after a verdict, if learners find it worth the extra key. |
| **A cap on new topics without a plan** | A plan can set `new-per-day`. Studying the whole course, a due review comes before a new topic, and that is the only brake. | The same limit in Para's settings, for the whole course. |
| **A course's stylesheet stays to itself** | Every course is on one page, so one course's unprefixed CSS restyles another course's cards and the app. | The builder scoping each course's stylesheets to its own cards, a change to the course format. |
| **One reading of the log** | Each course's session reads the whole log, so the log is in memory once per course. | One shared reading, which each session joins to its course. |
| **Plans in the standard** | Plans are Para's files, read from a course's `plans/` folder. | The shape on [Plans](./plans.md), once it settles, written into the Parameter specification, so any player reads a course's plans. |

## The app

| Not built | What there is now | What it would take |
| --- | --- | --- |
| **Live preview while writing** | The author opens the course again from **Courses** to see a change. | Watching the folder and rebuilding the files that changed. |
| **Keeping a build between runs** | The course is built each time it is opened. This is fast for the sizes that exist: see [How long things take](./app.md#how-long-things-take). | A cache on disk keyed by the contents of each file. It matters only for a course with thousands of files. |
| **A packaged release** | The app is run from this repository with `npm run tauri dev`. A release build has not been tested. | Building and signing it, and checking that the bundled example courses open. |
| **Asking before a course is opened** | A course's components run with the app's privileges, with no sandbox. The app opens any folder the person chooses without a question. | A prompt the first time a folder is opened, and a content security policy for the page. |
