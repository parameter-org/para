---
title: The course view
description: One course as a plan the learner controls, with ordering, goals, grouping, and an honest projection, and the file that makes it portable.
---

Para centres on the course. A course's page is where the learner sees where they stand, decides what comes next, and sets what they want done by when. Play still interleaves every course the learner is studying; this page is where each course is steered. It replaces the global views in [The experience](./experience.md).

It borrows from three tools that solved neighbouring problems:

- **Things**: a calm list with headings, a pie for progress, a clear line between *when I'll do it* and *when it's due*, and a Later list for what is not now.
- **Linear**: states that move on their own, milestones with target dates, a project graph of scope against done with a projected finish, and on track / at risk / off track.
- **Todoist**: priority levels, recurring work handled for you, sections the user makes, and keys for everything.

Learning differs from tasks in one way that shapes everything: **a learned topic does not stay done**. It decays, and comes back as a review. So the page shows two kinds of progress, learned and still held, and reviews are not tasks the learner manages. They are recurrence, done by the scheduler.

## The units

| Thing | Like | What it is |
| --- | --- | --- |
| **Course** | a project | The author's topics, and the learner's plan for them |
| **Topic** | an issue or a to-do | The unit that is taught, learned, and kept |
| **Section** | a heading | The author's grouping: a topic's folder |
| **Milestone** | a milestone or a deadline | The learner's: some topics, a date, and what must be true by it |
| **Review** | a recurring to-do | Automatic. Never listed one by one |

## Where a topic stands

A topic moves through states on its own as the learner studies. The learner can set two of them by hand.

```
          ┌──────── Later ◄── set by the learner
          ▼
 Locked ─► Ready ─► Learning ─► Learned ⇄ Due
                                   ▲
                    Known ─────────┘   set by the learner, after a short check
```

- **Locked**: something it needs is not learned yet.
- **Ready**: can be taught. Ready topics, in order, are the course's **Up next**.
- **Learning**: taught, and being answered until it is learned.
- **Learned**: passed; held above the retention target.
- **Due**: learned, and recall has fallen to the target. It is reviewed in Play without being asked for, and goes back to Learned.
- **Later**: left out of Up next until brought back, as Things' Someday. Its reviews stop too.
- **Known**: the learner says they already know it. Para asks its questions straight away, without the lesson; passing them makes it Learned, as if taught. A learner who knows the first half of a course gets through it in minutes instead of being taught it again.

## The page

```
 Probability                              ⌘K   ▶ Play    ⋯
 ◔ 3 of 9 learned · 2 held below target · ~ 28 Jan at your pace

 ┌ Midterm · 10 Feb · Ready, 95% ───────────── On track ┐
 │ ███████░░░░░░  4 of 6 learned     needs 1 a week     │
 └──────────────────────────────────────────────────────┘

 [ List ]  Map   Timeline                Group: Milestone ▾

 UP NEXT                                            drag to reorder
   ⋮⋮ ⚑1 Either one: the addition rule   Midterm        ~6 min
   ⋮⋮ ⚑2 Both: independent events        Midterm        ~6 min
   ⋮⋮    Counting arrangements                          ~8 min
 LEARNING
      Given that: conditional            ▁▃▆█           2 of 3
 LEARNED
      Equally likely outcomes            ▇▆▅▄▇▆   92%   in 9 days
      The complement                     ▇▅▄▃▂   71%   due
 LATER
      Updating beliefs: Bayes' rule
```

From the top:

1. **The header**: the course, **Play** (only this course), and a menu for its folder, sharing, and removing it.
2. **One line of truth**: learned out of total; how many learned topics are held below target now; and the projected finish. The pie fills as topics are learned.
3. **Milestones**, each a card: name, date, target, a bar, and its status, with the pace it needs against the pace the learner has. A course with no milestones shows **Set a goal** here instead.
4. **Views**: List, Map, and Timeline, all of the same topics.
5. **The list**, grouped. Every row has the topic, a sparkline of recall over the last 30 days, recall now, and when it is next due or how long it should take.

Selecting a row opens its **detail** in a panel on the right, as Linear does, without leaving the list.

### List

Grouped by **status** by default: Up next, Learning, Learned, Later. Up next is the only group whose order the learner sets.

**Group by** changes the headings:

- **Status**: what to do next. The default.
- **Section**: the author's outline, in the author's order, for seeing the course as it was written.
- **Milestone**: each milestone's topics, then those in none.

Filters are few and on the page: **due**, **weak** (recall under the target), and **not started**. Anything more is the command palette's job.

### Map

The prerequisite graph, laid out in layers: a topic sits to the right of what it needs. Each node is coloured by its state, so the map shows at a glance what is learned, what is open, and what is blocked and by what. Selecting a node opens the same detail panel. Hovering a node lights the chain it needs and what it unlocks.

### Timeline

The course over time, after Linear's project graph:

- **Scope**: topics in the course, or in a milestone, over time. Flat unless the learner moves topics to and from Later, or the course grows.
- **Learned**: topics learned, a line that rises.
- **Held**: topics learned and still above target, under the learned line. The gap between them is what has slipped and is waiting for review.
- **Projection**: the learned line carried forward at the learner's pace, to where it meets scope: the expected finish.
- Each milestone's date as a vertical mark, so it is plain whether the projection reaches scope before it.

## Control

Every control has one obvious place, and a key.

| Control | Where | How |
| --- | --- | --- |
| **What's next** | Up next | Drag a topic, or `⌥↑` `⌥↓`. A topic dragged above something it needs brings that with it, and says so. |
| **How much it matters** | a row's flag, or `1` to `4` | Priority, below. |
| **Not now** | a row's menu, or `L` | Later. And back. |
| **Already know it** | a row's menu, or `⇧K` | Known: a check, then Learned. |
| **Practise now** | a row's menu, or Enter | Plays that topic alone. |
| **A goal** | Set a goal, or `G` | A milestone: below. |
| **How much** | the course's menu | New topics a day, and minutes a day, for this course. |
| **How firmly** | the course's menu | The retention target for this course, when it should differ from the learner's. |
| **Notes** | the detail panel | The learner's own words on a topic. |

### Priority

Each topic has a priority from 1, the most, to 4, the default, as in Todoist, shown as a coloured flag. In a learning tool, priority answers one question: how much does it matter that I know this? So it does two things:

- **It orders.** Up next is sorted by priority, and by the learner's order within a priority. Dragging a topic past another of a different priority takes on that priority, so the list never contradicts itself.
- **It sets how firmly a topic is kept.** A priority 1 topic is held to a higher retention target than the course's, and a priority 4 topic to the course's own. The defaults are 0.95, 0.93, 0.91, and the course's target, each changeable. What matters most is reviewed more and forgotten least.

A course has a priority too, from the course's menu. It is the share of Play's time the course gets when several are being studied: priority 1 courses come up most.

A milestone's topics are raised as its date nears whatever their priority, so a deadline is never lost to a flag.

### Milestones

A milestone is the precise goal. It has:

- **A name**: Midterm, Week 6, Ready for the trip.
- **Its topics**: picked in the list, by section, or as everything up to a topic. Picking a topic brings what it needs.
- **A date.**
- **A target**: **Learned** (the default), **Ready** (predicted recall at least a level on the date, so reviews are bunched just before it), or **Covered** (taught and passed once, for keeping pace with a class).

Para then works out the pace it needs, at the learner's measured speed, and shows it before saving:

> 6 topics by 10 Feb needs about 1 a week, 12 minutes a day with reviews.
> At your pace: done 2 Feb. **On track**.

After that the card says **On track**, **At risk** (the projection lands within a few days of the date), or **Off track** (it lands after), and how to fix it: more time, a later date, or fewer topics. A milestone changes what Play asks: its topics are raised in Up next as its date nears, and for a Ready target, their reviews are timed to the date.

Milestones are ordered, like a syllabus. A course's final milestone is its completion date.

### Expected completion

At the learner's pace means: topics learned per study day over the last two weeks, and the minutes each took. Before there are two weeks, Para uses the course's new topics a day and the learner's minutes a day. The projection is a date and a range, "~ 28 Jan, 22 Jan to 6 Feb", because a single date would claim more than Para knows.

Reviews take time too. The projection counts the minutes the reviews already due will need, so a learner who adds a second course sees the first's date move, and why.

## Commands

Every action is a command, and the command palette is how a learner meets them. A **⌘K** button sits in every page's toolbar, so the palette is found without knowing the key, and Cmd or Ctrl with K opens it too.

- The palette lists what can be done **here**: on the selected topic, or the course, or anywhere. Typing filters it.
- **Each command shows its key** beside it. Using the palette is how the keys are learned, and once learned, the keys work without opening it.
- With the palette open, the keys work there too, on what is selected, so pressing `2` sets priority 2 without moving to it.
- A command that takes a value asks for it in the palette: a priority, a milestone, a date. A date can be typed as words, "next friday" or "10 feb", as Todoist takes it.

| Key | Does |
| --- | --- |
| `⌘K` | The command palette |
| `↑` `↓`, or `J` `K` | Move between topics |
| `Enter` | Practise the selected topic |
| `Space` | Open its detail, or close it |
| `1` `2` `3` `4` | Priority |
| `⌥↑` `⌥↓` | Move it up or down in Up next |
| `L` | Later, or back |
| `⇧K` | Known: check it, then learned |
| `M` | Add it to a milestone |
| `G` | New milestone |
| `V` | Next view: List, Map, Timeline |
| `⇧G` | Group by |
| `/` | Filter |
| `P` | Play this course |
| `⌘1` to `⌘9` | Go to a course in the sidebar |

Keys are single letters while a list has focus and nothing is being typed, as in Linear and Todoist, and they never fire inside a course's own content.

## Topic detail

- The title, section, and state; **needs** and **unlocks**, each a link.
- **Retention**: recall since the first answer, falling between answers and jumping at each one, carried forward, dashed, to the next review. Each answer is a mark, filled if recalled and hollow if missed. The retention target is a faint line; where the curve meets it is when the topic comes due.
- The numbers that matter: answers, right, recall now, stability in days, next review.
- The milestones it is in.
- The learner's note.
- Practise, Later, Known.

## The file

Everything the learner chooses is kept in one plain file per course, so it can be read, written by hand, shared, synced with the log, and honoured by any player. It is the learner's, not the course's, so it lives beside the log in the folder every Parameter player shares, under the course's source:

```
~/Library/Application Support/Parameter/study/github.com/parameter-org/courses/probability.toml
```

```toml
source = "github.com/parameter-org/courses/probability"

# For this course alone; the learner's defaults otherwise.
new-per-day = 2
minutes-per-day = 15
retention = 0.9

priority = 2

# Up next, in the learner's order within each priority. Ready topics not listed follow in the author's order.
order = ["addition", "independence", "counting"]

[topics]
bayes = "later"
outcomes = "known"
addition = { priority = 1 }
counting = { priority = 2, note = "Ask Dana about the handshake one." }

# Retention by priority, when the defaults do not suit.
[retention-by-priority]
1 = 0.97
2 = 0.94

[[milestone]]
title = "Midterm"
topics = ["outcomes", "complement", "addition", "independence", "conditional", "counting"]
by = 2027-02-10
target = "ready"
recall = 0.95

[[milestone]]
title = "Final"
topics = ["*"]
by = 2027-05-01
```

- Topics are named as the course names them, with `*` patterns as plans have them. When a course renames a topic, the names here follow, as the log's do.
- Milestones can be shared: a teacher puts the same `[[milestone]]` tables in the course's `plans/` folder, and adding one copies it here, where the learner can change it.
- A key a player does not know is kept, not dropped, so two players can share the file.

This file takes over from Para's `study.toml` and from plans as Para has them now:

| Today | In the file |
| --- | --- |
| Suspend | `later` |
| Skip until tomorrow | Gone. Later, or simply playing something else, covers it |
| Priority | `priority`, 1 to 4, on a topic or the course |
| Ask next | First in `order` |
| A plan's topics and `until` | A milestone |
| A plan's `new-per-day` | `new-per-day` |
| Practice mode | Practising a topic or milestone from the page; not stored |

### Toward the specification

The file is Para's first, as plans were. It is a candidate for the Parameter specification once its shape has held up, as a third part beside the course and the log:

- **The course** says what there is to learn. The author's.
- **The log** says what happened. Append-only, the learner's.
- **The study file** says what the learner wants. Edited in place, the learner's.

What the specification would fix is the file and its keys, and what `later`, `known`, and each target mean. How a player schedules toward a milestone, and how it projects a date, stay the player's own, as scheduling does now.

## What gets built first

Built so far: the study file with priority, order, Later, Known, notes, milestones, and per-course priority, new topics, minutes, and retention; the scheduler honouring them, with retention raised by priority and Ready milestones timing reviews to their dates; the page with its progress on it, milestones with pages of their own that topics are added to, and a List grouped by status, priority, section, or milestone, and a Map; the detail panel with the retention curve; and the palette with its keys. Known asks a topic's questions without its lesson, and is learned the usual way, by passing them; a shorter check is still to come.

1. The study file, read and written, with `order`, `later`, `known`, and milestones; the scheduler honouring them.
2. The page: the header line, the list grouped by status with drag to reorder and priority, the detail panel with the retention curve, and the command palette with its keys.
3. Milestones: the card, the form with its live pace, and on track / at risk / off track.
4. Expected completion and the Timeline.
5. The Map.
6. Group by section and milestone, filters, notes, and per-course minutes and retention.
