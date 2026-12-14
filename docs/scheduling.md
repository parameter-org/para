---
title: Scheduling
description: How Para's scheduler replays the log into memory, decides when a topic is learned and due, and chooses the next question, and the reason for each rule.
---

This page is the one statement of how Para's scheduler works. Each rule is followed by its reason.

The scheduler is not part of the standard. The [specifications](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/index.md) say what a course and a log are. This is one way to choose questions from them, using FSRS, and another player may choose by other rules. What any scheduler has to do is read the same courses and logs, and never teach a topic before the topics it [requires](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/course.md#5-requires).

The scheduler is `crates/para-study/src/scheduler.rs`. It is a pure function of four inputs: the course graph, the course's answers from the log, a clock, and a retention target. The same four give the same memory and the same next question. There is no random source.

## Two parts

**Memory is FSRS.** How a memory grows with a review, how it fades with time, and what a grade means are all [FSRS](https://github.com/open-spaced-repetition/fsrs-rs), through the `fsrs` crate with its default parameters. `para-study` has no formula of its own. A topic is one FSRS card, and an answer is one FSRS review. A course reports a [result](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/course.md#6-results-and-grading), not a grade, so this scheduler makes the grade: see [A result as a grade](#a-result-as-a-grade).

**The graph is ours.** FSRS schedules cards that have nothing to do with each other. A course is a graph of topics joined by [`requires`](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/course.md#5-requires), and two things come from that:

- when a topic counts as learned
- which topic may be taught next

## What FSRS is given, and what it gives back

A review is a grade and the time since the last review of that card. FSRS has four grades: Again, a lapse, and Hard, Good, and Easy, a recall with less or more effort. FSRS keeps two numbers per card. Stability is how many days it takes for recall to fall to 90%. Difficulty runs from 1 to 10. From those and the time elapsed it gives the chance of recall now, and how many days until recall falls to any target.

| The scheduler asks | FSRS call |
| --- | --- |
| the memory after a review | `memory_state`, stepping one review from the current state |
| recall now | `current_retrievability` |
| days until recall reaches the target | `interval_at_retrievability` |

### A result as a grade

A course reports a result: a score from 0 to 1, which passed when it reached the question's pass mark. A log line may also say how hard the answer felt, when the player asked. FSRS wants one of its four grades. This scheduler makes one, in `Grade::of`:

| The result | The grade |
| --- | --- |
| did not pass | Again |
| passed, and the effort was hard | Hard |
| passed, and the effort was easy | Easy |
| passed | Good |

*Why so.* FSRS treats Again as a lapse and the other three as recalls, and the grade changes how much the memory grows. Whether the answer passed is the author's judgment of whether the learner has the idea, so it decides lapse or recall. Effort is the one thing beyond that which FSRS's Hard and Easy stand for. The score beyond passing, the duration, and how easy a `choice` question was to guess are kept in the log and not used yet: they are on [Limits and what is next](./limits.md).

The retention target is FSRS's desired retention. It is the person's, it lies in `0.5..=0.99`, and it changes when a topic is due and nothing about the memory. It is never written to the log. [Using the app](./using.md#retention) says where it is set.

The parameters are FSRS's defaults. FSRS can fit them to a person from their review history, and the log is that history in the form its optimizer reads. Fitting is [not done yet](./limits.md).

## Replay

Sort the answers as [the log](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/log.md#reading) describes, and walk them in that order. Three rules apply to each one.

### Every answer is a review of its topic

The first answer gives the topic a memory: a stability, in days, and a difficulty. Each later one updates that memory with the time since the last review and the grade. This is one step of the FSRS model, and FSRS decides everything about it, including how little a second review counts when it comes minutes after the first.

The answers made while a topic is being learned are reviews like any other. By the time a topic is learned its memory already reflects them, including the misses.

### A topic is learned after three counted successes

While a topic is not learned, the scheduler keeps a list of counted successes for it, oldest first.

- A recall, which is a result that passed, adds the question to the list, unless that question is already on the list while another question of the topic is not. So a repeat of one question counts only after every question has a counted success.
- A result that did not pass removes the newest entry and leaves the rest.
- The answer that brings the list to 3 (`PASSES`) makes the topic learned. It stays learned.

*Why.* FSRS gives a card a memory at its first review and has no notion of the card being taught. A course needs one, because a topic unlocks the topics that require it. Three comes from Rawson and Dunlosky (2011), who set an initial criterion of three correct recalls before spacing began. Counting misses comes from the work on mastery criteria: a count that ignores misses passes someone who answers at chance, and one that clears itself on every miss throws away real evidence when answers are noisy (Pelánek, 2018). Taking one back sits between the two.

## Recall, due, and depth

**Recall**, at any moment, is FSRS's retrievability for the topic's memory and the time since its last review.

**Due** means the topic is learned and recall has fallen to the target. The time until then is FSRS's interval for the target. Neither is stored.

**Depth** is `0` for a topic with no prerequisites. Otherwise it is one more than the deepest prerequisite. Depth uses `requires` only.

A prerequisite that has faded is still learned. It is due, and it does not lock anything.

## The next question

1. **Continue a started topic.** If any topic is not learned and has at least one answer, continue it. The kind is teach, and the question is the teach question in step 5. Among several such topics, the largest answer count wins. This hold lasts until the topic is learned, including across sessions, because it is replayed from the log. A due review of another topic waits.
2. **Otherwise collect candidates.** A learned topic that is due is a review. A topic that is not learned, whose every prerequisite is learned, is a teach.
3. **Set aside the topic just answered.** If the topic of the latest answer is a candidate and another candidate exists, drop it. Latest means the last in the log's order, `(at, id)`. Step 1 does not do this.
4. **Sort the rest and take the first.** The order is:
   1. a due review before a new topic
   2. higher recall
   3. the topic's place in the [course order](https://github.com/parameter-org/parameter/blob/main/docs/src/content/docs/spec/course.md#order)
5. **Choose the question.** A teach starts at `questions[answers % count]` and takes the first question from there, wrapping around, that has no counted success. If every question has one, it asks `questions[answers % count]`. A review asks `questions[reviews % count]`.

No candidate means there is nothing to teach and nothing due.

The lesson is shown on a teach when the topic has had no answers yet. A review does not show it first.

The choice also says whether it is `continuing` a started topic, from step 1.

*What that order does, on purpose.*

- A started topic is finished before anything else.
- A due review comes before a new topic, so new topics never outrun the reviews they leave behind.
- Among reviews, the one nearer the target comes first. A topic that has collapsed stays due and is reached in turn.
- The topic just answered is set aside once, so two topics are interleaved.

*What it takes from learning research.*

- **Retrieval, spaced.** Practice testing and distributed practice are the high-utility techniques in Dunlosky and colleagues (2013). Every answer in the log was produced by the learner: a lesson that was only read is a line of its own, and is not an answer.
- **Finish the new procedure, then switch.** Rohrer, Dedrick, and Stershic (2015) found interleaving beats blocking. The scheduler stays on a topic until it is learned and then leaves it.
- **Examples, then the answer.** Sweller and Cooper (1985). The lesson is shown the first time a topic comes up, before its first question. It is logged as a lesson, which this scheduler does not use yet.
- **Do not let new topics outrun review.** Reddy and colleagues (2016) describe a tipping point when new items arrive faster than reviews can be kept up. Putting due reviews first in step 4 is the brake. There is no cap on new topics in a session.

## Rules and the queue

Everything above is the default. The learner and their [plan](./plans.md) can ask for something else, as a set of rules, `Rules` in `scheduler.rs`, and the scheduler then lists everything it would ask, in order: the **queue**. The next question is the queue's first.

- **Topics in play.** Only these are considered, for a started topic too. A topic set aside, suspended or skipped, is out of play.
- **Pinned.** A topic the learner asked for next comes first, even when it is not due, unless it is locked.
- **Preferred.** Within due reviews, and within new topics, a preferred topic comes first. A due review still comes before any new topic.
- **New topics a day.** Once that many topics have a first answer since the day began, no new topic is queued. A started topic is still continued.
- **Practice.** Instead of the schedule, every question in play of a topic that is learned or ready, whether due or not: the one answered longest ago first, never-answered first of all, then the topic recalled least. The topic just answered moves back one place, as on the schedule.

*Why.* A learner preparing for an exam needs every question in scope, not only the due ones, and the one they have not seen longest is the one most worth seeing. Practice answers are ordinary answers: FSRS gives one soon after the last little weight, so cramming does not push the next review far off. No rule lets a locked topic be taught, because a topic is never taught before what it requires.

With no rules, the queue's first is exactly the question the steps above choose: `the_default_rules_queue_starts_with_the_next_question` holds it, and every rule has a test named for it.

## What the scheduler cannot see

`crates/para-study/tests/graph_stress.rs` drives the scheduler from the outside and records three things it cannot check.

**Whether a topic's questions are equivalent.** `a_mixed_question_pool_can_master_a_skill_it_never_tested` answers three questions that test one thing, in a topic whose fourth question tests another, and the topic is learned. Authors have to make the questions of a topic equivalent.

**Whether the learner is the model.** `our_schedule_reviews_a_foreign_learner_late` runs a learner whose memory follows other rules. Across 240 reviews given when FSRS's defaults predicted recall of 0.898, the learner's own chance of recall averaged 0.735, and they recalled 75% of the time. Default parameters are an average over many people. Fitting them to one person's log is what closes that gap.

**Whether a `requires` edge is needed.** A gate that never shows a locked topic cannot be found wrong from the log. In `a_false_order_is_invisible_until_a_probe_bypasses_the_gate`, with a `requires` edge that was not needed, the later topic had no answers before the earlier one was learned, and the run had 1 failure. Without the edge, it was taught first and failed 71 times in 80 answers. A probe that shows a locked topic without teaching it would audit an edge. There is no such record.

## In the code

| What | Where |
| --- | --- |
| The graph and what it refuses | `Graph::new` in `scheduler.rs` |
| One-off replay | `progress` and `next_question` |
| A replay that is kept and added to | `Replay`, which a `Session` holds. It replays the log once, and `push` adds each new answer, so a step costs the same with a hundred answers in the log as with a hundred thousand. |
| The tests that hold each rule | The `tests` module of `scheduler.rs`. Each test is named for the rule it holds, such as `a_miss_takes_back_the_latest_counted_success`. |

Run them with `cargo test -p para-study`. A change to a rule on this page is a change to one of those tests.
