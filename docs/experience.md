---
title: The experience
description: Who Para is for, the moments it has to get right, what gives a learner value, and the views that follow from them.
---

This is the design Para is built toward. It starts from people and moments, not screens. The screens come last, and each one has to earn its place by serving a moment below.

## What Para is for

Para trains a person's memory and understanding over a lifetime, across school, work, and curiosity. A person brings many courses, made by many people, and Para turns them into one stream of learning that fits the time they have and the goals they set.

It is one tool for a child learning their times tables, a student with four exams in December, and a champion who studies for hours a day and wants control of every parameter. The same core serves all three; what changes is how much of it is shown. See [From a child to a champion](#from-a-child-to-a-champion).

Value, in order:

1. **Minutes well spent.** The most durable learning for each minute, without the learner having to plan it. Spacing, retrieval, interleaving, and feedback are the app's job, not the learner's.
2. **No friction to start.** Opening the app and learning are the same act. Every decision put in front of that costs sessions that never happen.
3. **Trust.** The learner believes nothing is being forgotten. Reviews appear when they should, without being asked for, and a missed week does not punish them.
4. **Goals that hold.** "This material, learned, by this date" is a commitment Para plans for, tracks, and warns about early, not a hope.
5. **Agency when wanted.** The learner can steer: this course now, that topic next. Steering is always available and never required.
6. **Getting courses.** A course from a friend, a teacher, or the web is one link away, and it stays up to date.
7. **Seeing it work.** Now and then, evidence that they know more than they did.

Anything on screen that serves none of these goes.

## Who, and in what situation

The same person is in different situations at different times. Para has to serve the situation, not a persona.

| Situation | What they want | What goes wrong today in most apps |
| --- | --- | --- |
| **A spare five minutes** | Something useful, right now, that ends cleanly | A dashboard to read before anything happens |
| **A proper session** | To learn something new and keep the old | A choice between "new" and "review" they cannot judge |
| **Keeping sharp** | Old courses kept alive, nothing new added | Finished courses either nag or are forgotten |
| **A deadline** | One course, a part of it, ready by a date | No way to say "Friday", so spacing is wrong for the exam |
| **Several deadlines** | Four exams in three weeks, each with its own scope | Each competes for the same minutes with no arbitration |
| **A syllabus** | Keep pace with a class: chapter 4 by week 6 | Cramming, because nothing paced the new material |
| **Training seriously** | Hours a day, measured, tuned | Hidden scheduler, no numbers, no control |
| **A child** | Short, encouraging, read aloud, set up by a parent | Reading-heavy screens, stats, settings |
| **Back after a gap** | To pick up without guilt | A wall of 400 due cards, then giving up |
| **A course from someone** | To see what it is and start | Downloading, importing, and configuring |
| **Deep in one subject** | To keep going in that course alone | Being dragged into other courses' reviews |
| **Curious how it's going** | A sense of progress | Charts that need interpreting |

## The moments

### The first open

There is nothing yet. The screen says what Para does in one line and offers a few courses to start, plus a field to paste a link. Choosing one starts its first lesson straight away. A learner who opens Para for the first time is learning within half a minute, with no account or settings.

### Every open after

The app opens on **Play**, with the next card ready and the queue beside it. There is no home page to read first. Press Space or Enter, or just start reading.

What is ready is the scheduler's best choice for the time of day and what is due. A session opens with a couple of quick reviews as a warm-up, then a new lesson, then its questions spread out with older reviews between them. This is interleaving and successive relearning, done for the learner.

### During

- A lesson reads like a page. A question is answered, gets feedback at once, and a missed one comes back later in the same session.
- The queue shows what is coming. The learner can drag to reorder, move one to the top, or remove one for today. The scheduler keeps filling the queue, so it never runs dry while there is anything worth doing.
- Stopping is never a decision. Close the window mid-lesson and Para opens there next time.

### Enough for today

The learner sets a daily target once, in minutes, and the default is 15. A small ring fills as they go. When it fills there is a calm moment: done for today, with what they learned. **Keep going** carries on into the queue. The endless queue keeps agency; the target gives an end, and endings are what bring people back tomorrow.

### Steering

Every course in the library is in one of three states, set from the course:

- **Learning**: new topics and reviews.
- **Keeping sharp**: reviews only, nothing new. This is where finished courses live, for life.
- **Paused**: nothing.

This replaces "every course" and "only this course". To go deep in one course for a while, the learner presses **Play** on that course. The queue becomes that course until they clear it.

A **goal** says what should be true by when: "Probability, chapters 3 to 5, learned by 10 January". Goals are how deadlines, syllabi, and exams are expressed, and they are the subject of their own section, [Goals](#goals).

A single topic can be **practised now**, **asked next**, or **set aside**, from its row in the queue or in the course.

### Back after a gap

Para never shows a backlog count. Overdue reviews are ranked by how close each is to being forgotten and fed in at a sustainable rate, mixed with a little new material so the return feels like progress, not penance. The daily target is the same as ever.

### Getting a course

A course is a Git address, the same `source` the course declares. Adding one is:

- **A link.** `para://add?source=github.com/someone/course`, from a web page, a message, or a QR code, opens a preview: title, author, description, topics, and size. **Add** fetches it and starts its first lesson. Pasting an address into Para does the same.
- **Browse**: a short, curated list of courses, read from a public index, so there is always something to start.
- **A folder**, for authors working on a course.

Para keeps added courses up to date in the background. When an update renames topics, progress follows them. A course that fails to update keeps working at the last good version.

Sharing is copying the link. A private course is a private repository; Para uses the learner's Git credentials and needs nothing more.

### Making a course

Authors use the folder route and the `parameter` tool. Para's part is to show a course from a folder the moment it changes, so writing and playing are one loop. Authoring inside Para is out of scope for now.

### How it's going

A learner rarely wants stats, but sometimes wants reassurance. Each course shows how much is learned and how firmly. One quiet weekly view shows minutes, what was learned, and how much of the old is still held. There are no streak penalties, and no guilt.

## Goals

A goal is a precise statement Para can plan against. It has five parts, and only the first two are required.

| Part | What it says | Example |
| --- | --- | --- |
| **Scope** | Which material: a course, some topics, or a pattern | Probability, topics 3 to 5 |
| **By** | The date it must be true on | 10 January |
| **Target** | What "true" means (below) | Learned, recall 95% on the day |
| **Pace** | How the new material is spread | Evenly; front-loaded; or to a syllabus |
| **Budget** | The time the learner will give it | 20 minutes a day, not Sundays |

### Kinds of target

- **Covered**: every topic in scope has been taught and passed. For keeping up with a class.
- **Learned**: every topic in scope is learned, as the course defines it. The default.
- **Ready**: on the date, predicted recall across the scope is at least the target, say 95%. Para compresses spacing so reviews land in the days before, not the day after. For exams.
- **Mastered**: a mixed test across the scope passes at a mark, say 90%, on or before the date. Para schedules practice tests toward it. For certifications and competitions.
- **Kept**: from now on, recall in scope stays above a level. No date. For a lifetime of keeping sharp; this is what Keeping sharp on a course is, made exact.

### A plan Para works out, and keeps honest

When a goal is set, Para works out the daily load it needs: new topics a day, the reviews they bring, and the minutes those take at this learner's own pace, measured from their log. It shows this before the goal is saved:

> Needs about 22 minutes a day, 3 new topics a day until 2 January, then review only.
> You have 15 minutes a day. [Raise to 25] [Move to 14 January] [Drop topic 5]

Every day after, the goal shows where the learner stands against the plan: **on track**, **ahead**, or **behind by N topics**. It says so as soon as the plan slips, with the same three remedies: more time, a later date, or a smaller scope. A goal is never silently failed.

### Several goals at once

Goals share the learner's time. Para plans them together, earliest deadline first, weighted by how far behind each is, and inside each goal's budget. When the total does not fit the time the learner has, Para says which goal will slip and by how much, at the moment the conflict appears, not on the day.

Order matters to people, so the learner can also rank goals. A ranked goal wins ties.

### A syllabus

A pace can follow dates inside the goal: topic 1 to 3 by 1 October, 4 to 6 by 15 October, and so on. A teacher writes this once as a plan file and shares it with the course. The class adds it as a goal in one step, and each student gets the same milestones, planned around their own pace.

### Where goals come from

- Made in Para, from a course's page or from Progress, in a short form with the plan shown live as it is filled in.
- Shared as a plan file: by a teacher, a coach, a course's author ("ready for the exam in 6 weeks"), or the learner's own past self.
- Plan files stay the scriptable format. Everything above is a key in one, so a goal made in Para can be saved, edited by hand, and shared.

## From a child to a champion

One app, three depths. Each person, or the parent who sets the app up, chooses how much is shown; nothing about the learning underneath changes.

### For a child

- **Profiles.** A family shares one computer, so Para has a learner picker at launch, one log each. A child's profile can be set up and locked by a parent: which courses, which goals, how long a day.
- **Play is everything.** No sidebar, no library, no settings. Big cards, large type, the lesson read aloud, answers by tapping or speaking, never only by typing.
- **Encouragement, not numbers.** The daily ring, a gentle celebration when it fills, and no percentages or recall figures. A missed answer is "Let's try that again later."
- **Short by default.** Ten minutes, then done.
- The parent sees the child's progress and goals from their own profile.

### For a student

The default depth, as described in the rest of this document: Play, Library, Progress, Settings; goals with deadlines and warnings; the queue to steer when wanted.

### For a champion

Everything a student has, and the controls and evidence to train seriously:

- **The scheduler, open.** Retention per course and per goal; new topics a day; caps on reviews; the steps a missed question takes to come back; how strongly courses are interleaved. Every value has a default and a one-line effect, shown where it is set.
- **Numbers that mean something.** Recall predicted against recall measured, which tells whether the schedule can be trusted; retention curves by course and topic; time per card; the forecast of daily load for the weeks ahead.
- **Practice tests**, timed, in exam conditions, from any scope, scored and logged.
- **Scripting.** Plan files for every goal and rule; the log as plain files to analyse; the command palette for every action.

Depth is a setting on the profile, not a mode the app switches in and out of, so a champion never sees the child's view by accident and a child never meets the scheduler's parameters.

## The views

> Superseded in part by [The course view](./course-view.md): the course page is now where a learner steers, and Play interleaves the courses being studied.

A student's depth has four places. Each is listed with the moments it serves. A child's depth is Play alone.

### Play

The default view: first open, every open, during, and enough for today.

- The **card** takes the centre, in a reading column. A simulation or wide component can take the full width.
- **Up next** is a panel on the right, as in a music player. Each item is a row like a track: the course's colour, the title, what kind of card it is (lesson, question, or review), and roughly how long it takes. Rows drag to reorder, and each has a small menu. The panel collapses for reading, leaving a one-line peek of what comes next.
- Above the queue sit the daily ring and the goal most at risk, if any is behind.
- When Play is showing one course or one goal, the panel's header says so, with a way back to everything.

### Library

Getting a course, steering, and how it's going.

- Your courses, each with its colour, progress, and state (learning, keeping sharp, or paused).
- A course opens to its page: description, topics in the author's order with where each stands, **Play this course**, its state, **Set a goal**, **Share** (copy link), and, quietly, its folder and removing it.
- **Add** at the top: paste a link, or browse.

### Progress

Goals first: each with its target, its date, and whether it is on track, ahead, or behind, with the remedies when it is behind. **New goal** is here. Below the goals, the week: minutes, what was learned, and how much of the old is held. At a champion's depth, the deeper numbers open from here.

### Settings

At the bottom of the sidebar: daily target, new topics per day, retention, appearance, text size, and where data is kept.

### The frame

A slim sidebar holds Play, Library, and Progress, and Settings and the learner's profile at the foot. It collapses, and it hides on its own while a card is being read, the way a reader's chrome does. Cmd or Ctrl with K reaches every action from anywhere.

## Look and feel

- Calm, like a good reader, not a to-do list: no checkboxes, no rings of status on every row, and no blue headings.
- The card is the hero. The chrome is the system's own font, small and quiet. Course content keeps Parameter's type.
- Each course has a colour, chosen by the course or derived from its name, so the queue reads at a glance.
- Motion is for continuity only: a finished card moves out and the next moves in.
- Keyboard first: Space or Enter for next, numbers for options, and the queue reachable by keyboard.

## What changes from today

| Today | Becomes |
| --- | --- |
| Today view and a Start button | Play, opened straight onto the next card |
| "Every course" and plan drop-down | Course states, Play this course, and goals |
| Review as a separate idea | Reviews interleaved in the queue, never named as a mode |
| Session as a separate screen | The card in Play; the frame recedes while reading |
| Queue as a sheet | Up next, always beside the card |
| Add course from a folder | A link, browse, or a folder, with updates |
| Stats as a place | Progress: goals first, then the week |
| One learner per computer | Profiles, each with a depth: child, student, or champion |

## Open questions

- Course colour: a field in the manifest, or derived from the source?
- The public index for Browse: a repository in `parameter-org`, or a file served with the docs?
- Daily ring: minutes, or cards? Minutes respects that a lesson takes longer than a review.
- How much the learner may reorder before the scheduler's spacing suffers, and whether Para says so.
- **Ready** and **Kept** need a recall prediction across a scope on a future date. The scheduler predicts recall per topic today; projecting it forward is the work goals depend on, and it belongs in `para-study`, tested.
- **Mastered** needs practice tests, which need the format to mark questions as fit for a test. That is a question for the Parameter spec.
- A parent's view of a child's profile: on the same computer it is the same log folder. Across computers it is sync, which Para leaves to the learner today.
