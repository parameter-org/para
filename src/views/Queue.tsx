// The queue: everything the scheduler would ask, in the order it would ask it, with what
// the learner can do to each topic, and what is set aside.

import type { QueueView } from "../types";
import { ago, recallText, TopicActions, WhyBadge } from "./shared";

export function Queue({ queue, onChanged }: { queue: QueueView | null; onChanged: () => void }) {
  if (!queue) return <div className="view" />;
  const preferred = new Set(queue.prefer);
  const practice = queue.plan?.mode === "practice";
  // A topic appears once in the schedule; practice lists each question.
  const seen = new Set<string>();
  return (
    <div className="view">
      <div className="work wide">
        <h1 className="prompt">Queue</h1>
        <p className="quiet">
          What comes next, in order{queue.plan ? `, by the plan “${queue.plan.title}”` : ""}. Answering one changes what
          follows: a topic you just answered waits a turn, and a miss keeps a topic close.
          {queue.newPerDay != null ? ` New topics today: ${queue.startedToday} of ${queue.newPerDay}.` : ""}
        </p>

        <section className="panel">
          <header className="panel-head">
            <h2>Up next</h2>
            <span className="label">{queue.items.length}</span>
          </header>
          {queue.items.length ? (
            <ol className="rows numbered">
              {queue.items.map((item) => {
                const first = !seen.has(item.topic);
                seen.add(item.topic);
                return (
                  <li key={`${item.topic} ${item.question}`} className="row">
                    <WhyBadge why={item.why} />
                    <span className="row-title">
                      {item.title}
                      {practice ? <span className="row-sub">{item.question}</span> : null}
                    </span>
                    <span className="row-meta">
                      {item.recall != null ? `recall ${recallText(item.recall)}` : "not started"}
                      {practice ? ` · ${ago(item.lastAskedDays)}` : ""}
                    </span>
                    {first ? (
                      <TopicActions
                        topic={item.topic}
                        preferred={preferred.has(item.topic)}
                        pinned={queue.pinned === item.topic}
                        aside={null}
                        onDone={onChanged}
                      />
                    ) : (
                      <span className="row-actions" />
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="quiet">Nothing to ask now.</p>
          )}
        </section>

        {queue.setAside.length ? (
          <section className="panel">
            <header className="panel-head">
              <h2>Set aside</h2>
              <span className="label">{queue.setAside.length}</span>
            </header>
            <ul className="rows">
              {queue.setAside.map((item) => (
                <li key={item.topic} className="row">
                  <span className="badge">{item.why === "suspended" ? "Suspended" : "Skipped"}</span>
                  <span className="row-title">{item.title}</span>
                  <span className="row-meta">
                    {item.until ? `until ${new Date(item.until * 1000).toLocaleString()}` : "until you bring it back"}
                  </span>
                  <TopicActions
                    topic={item.topic}
                    preferred={false}
                    pinned={false}
                    aside={item.why}
                    onDone={onChanged}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
