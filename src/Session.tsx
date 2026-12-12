// The study session: a column of cards, read top to bottom. A lesson, then a question,
// then its verdict, and the scheduler's next piece below that. The column scrolls the
// way any page does, so a lesson taller than the window is simply scrolled. Moving on
// brings the next card to the top.
//
// Input is deliberately small. Enter moves on. A digit picks a choice or a judgment. The
// platform key with L shows the lesson. Everything else is left to the page: arrows and
// the trackpad scroll, and a component in a lesson or a question gets the pointer on its
// own elements and can ask for the keyboard with `useKeys`.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { explain, loadStep, recordLesson, submitAnswer } from "./api";
import { type AskCard, type Card, cardsFor, progressOf, same, scheduleNote, verdict } from "./cards";
import { CourseContent } from "./content";
import { type KeyHandler, type Keys, KeysContext, type Question, QuestionContext } from "./runtime";
import { choiceForKey, dueIn, JUDGMENTS, judgmentForKey, modifierLabel } from "./text";
import type { Step, TopicCard } from "./types";

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && !target.disabled;
}

export interface SessionProps {
  topics: TopicCard[];
  /** Called after each logged answer, to re-read the course. */
  onLogged: () => Promise<void>;
}

/** What a reply adds to the text on the card: a reveal, a choice, or a result. */
interface Send {
  revealed?: boolean;
  choice?: string;
  score?: number;
  response?: string;
}

export function Session({ topics, onLogged }: SessionProps) {
  const [cards, setCards] = useState<Card[]>([]);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // What the handlers below read. They are attached once and must see the latest state.
  const live = useRef({ cards, at, busy });
  live.current = { cards, at, busy };
  // Fetched while the verdict is up, so moving on does not wait on the round trip.
  const upcoming = useRef<Promise<Step | null> | null>(null);
  // The key handlers of the components on each card.
  const handlers = useRef(new Map<string, Set<KeyHandler>>());
  const elements = useRef(new Map<string, HTMLElement>());

  const patch = useCallback((id: string, change: Partial<AskCard>) => {
    setCards((all) => all.map((card) => (card.id === id && card.kind === "ask" ? { ...card, ...change } : card)));
  }, []);

  // A question's time starts when it becomes the current card.
  useEffect(() => {
    const card = cards[at];
    if (card?.kind === "ask" && card.askedAt == null) patch(card.id, { askedAt: performance.now() });
  }, [cards, at, patch]);

  // A lesson's time starts when it becomes the current card, and is logged when the learner leaves it.
  const lessonShownAt = useRef<number | null>(null);
  useEffect(() => {
    lessonShownAt.current = cards[at]?.kind === "lesson" ? performance.now() : null;
  }, [cards, at]);

  useEffect(() => {
    let current = true;
    loadStep().then(
      (next) => {
        performance.mark("parameter:step");
        if (current) setCards(cardsFor(next));
      },
      (reason) => current && setError(explain(reason)),
    );
    return () => {
      current = false;
    };
  }, []);

  // Bring the current card to the top, and put the caret in its answer field.
  const currentId = cards[at]?.id;
  const currentPhase = cards[at]?.kind === "ask" ? (cards[at] as AskCard).phase : null;
  useEffect(() => {
    if (!currentId) return;
    const el = elements.current.get(currentId);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [currentId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new phase can bring a new field to put the caret in
  useEffect(() => {
    if (!currentId) return;
    const field = elements.current.get(currentId)?.querySelector<HTMLElement>(".field:not(:disabled)");
    field?.focus({ preventScroll: true });
  }, [currentId, currentPhase]);

  const forward = useCallback(async () => {
    const { cards, at, busy } = live.current;
    if (busy) return;
    const leaving = cards[at];
    if (leaving?.kind === "lesson" && lessonShownAt.current != null) {
      const seconds = (performance.now() - lessonShownAt.current) / 1000;
      lessonShownAt.current = null;
      recordLesson(leaving.step.topic, Math.round(seconds * 10) / 10).catch((reason) => setError(explain(reason)));
    }
    if (at < cards.length - 1) {
      setAt(at + 1);
      return;
    }
    const card = cards[at];
    if (card?.kind !== "ask" || card.phase !== "result") return;
    const pending = upcoming.current;
    upcoming.current = null;
    setBusy(true);
    setError(null);
    try {
      const next = cardsFor(await (pending ?? loadStep()));
      setCards((all) => [...all, ...next]);
      setAt(cards.length);
    } catch (reason) {
      setError(explain(reason));
    } finally {
      setBusy(false);
    }
  }, []);

  const send = useCallback(
    async (id: string, extra: Send) => {
      const { cards, at, busy } = live.current;
      const card = cards[at];
      if (busy || !card || card.id !== id || card.kind !== "ask" || card.phase === "result") return;
      if (extra.choice) patch(id, { picked: extra.choice });
      setBusy(true);
      setError(null);
      try {
        const outcome = await submitAnswer({
          questionId: card.step.questionId,
          revealed: extra.revealed ?? false,
          text: card.text.trim() || null,
          choice: extra.choice ?? null,
          score: extra.score ?? null,
          response: extra.response ?? null,
          duration: card.askedAt == null ? null : (performance.now() - card.askedAt) / 1000,
        });
        if (outcome.logged) {
          patch(id, { outcome, phase: "result" });
          upcoming.current = loadStep();
          upcoming.current.catch(() => {});
          onLogged().then(
            () => patch(id, { settled: true }),
            (reason) => setError(explain(reason)),
          );
        } else if (extra.revealed) {
          patch(id, { outcome, phase: "revealed" });
        } else if (card.step.check.kind === "self") {
          patch(id, { outcome, phase: "rate" });
        }
      } catch (reason) {
        patch(id, { picked: null });
        setError(explain(reason));
      } finally {
        setBusy(false);
      }
    },
    [onLogged, patch],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.isComposing) return;
      const { cards, at, busy } = live.current;
      const card = cards[at];
      if (!card) return;
      const inField = typing(event.target);
      const withMod = event.metaKey || event.ctrlKey;

      // A component on the current card gets the key first, unless someone is typing.
      if (!inField && !withMod) {
        for (const handler of handlers.current.get(card.id) ?? []) {
          if (handler(event) === true) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
        }
      }
      if (busy) return;

      if (withMod) {
        if (event.key.toLowerCase() === "l" && card.kind === "ask" && card.step.hasLesson) {
          event.preventDefault();
          patch(card.id, { lessonOpen: !card.lessonOpen });
        } else if (
          event.key === "Enter" &&
          card.kind === "ask" &&
          card.step.check.kind === "self" &&
          card.phase !== "rate"
        ) {
          event.preventDefault();
          void send(card.id, {});
        }
        return;
      }
      if (inField) return;
      // A focused button answers to Enter and Space by itself.
      if (event.target instanceof HTMLButtonElement && (event.key === "Enter" || event.key === " ")) return;

      if (event.key === "Enter" && (card.kind === "lesson" || (card.kind === "ask" && card.phase === "result"))) {
        event.preventDefault();
        void forward();
        return;
      }
      if (card.kind !== "ask" || card.phase === "result") return;
      if (card.phase === "rate") {
        const score = judgmentForKey(event.key);
        if (score == null) return;
        event.preventDefault();
        void send(card.id, { score });
        return;
      }
      if (card.step.check.kind === "choice") {
        const choice = choiceForKey(event.key, card.step.check.choices);
        if (choice == null) return;
        event.preventDefault();
        void send(card.id, { choice });
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [forward, patch, send]);

  const keysFor = useCallback((id: string): Keys => {
    return {
      subscribe(handler) {
        const set = handlers.current.get(id) ?? new Set<KeyHandler>();
        handlers.current.set(id, set);
        set.add(handler);
        return () => set.delete(handler);
      },
    };
  }, []);

  return (
    <main className="study" aria-label="Study">
      {cards.map((card, index) => (
        <section
          key={card.id}
          className="card"
          ref={(el) => {
            if (el) elements.current.set(card.id, el);
            else elements.current.delete(card.id);
          }}
          // A card that is not the current one can be read and not answered.
          inert={index !== at}
        >
          <div className="work">
            <CardView
              card={card}
              topics={topics}
              busy={busy}
              keys={keysFor(card.id)}
              onForward={forward}
              onSend={send}
              onPatch={patch}
            />
            {index === at && error ? (
              <p className="error" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        </section>
      ))}
      {!cards.length && error ? (
        <p className="error center" role="alert">
          {error}
        </p>
      ) : null}
    </main>
  );
}

interface CardProps {
  card: Card;
  topics: TopicCard[];
  busy: boolean;
  keys: Keys;
  onForward: () => void;
  onSend: (id: string, extra: Send) => void;
  onPatch: (id: string, change: Partial<AskCard>) => void;
}

function CardView(props: CardProps) {
  const { card, topics, busy, onForward } = props;
  if (card.kind === "empty") {
    const learned = topics.filter((topic) => topic.dueInDays != null).length;
    const waits = topics.map((topic) => topic.dueInDays).filter((wait): wait is number => wait != null && wait > 0);
    return (
      <>
        <p className="eyebrow">
          <span className="status">All caught up</span>
        </p>
        <h1 className="prompt">Nothing is due.</h1>
        {topics.length ? (
          <p className="quiet">
            {learned} of {topics.length} learned.{waits.length ? ` Next review ${dueIn(Math.min(...waits))}.` : ""}
          </p>
        ) : null}
      </>
    );
  }
  if (card.kind === "lesson") {
    return (
      <KeysContext.Provider value={props.keys}>
        <div className="eyebrow">
          <span className="where">
            <span className="status">Lesson</span>
          </span>
        </div>
        <h1 className="prompt">{card.step.title}</h1>
        <article className="paper">
          <CourseContent path={card.step.lessonPath} />
        </article>
        <NextButton label="Next" busy={busy} onClick={onForward} />
      </KeysContext.Provider>
    );
  }
  return <Ask {...props} card={card} />;
}

function Key({ children }: { children: string }) {
  return <kbd aria-hidden="true">{children}</kbd>;
}

function NextButton({ label, busy, onClick }: { label: string; busy: boolean; onClick: () => void }) {
  return (
    <div className="actions">
      <button type="button" className="primary" aria-keyshortcuts="Enter" disabled={busy} onClick={onClick}>
        {label} <Key>↵</Key>
      </button>
    </div>
  );
}

function Labelled({ label, text }: { label: string; text: string | null | undefined }) {
  if (!text) return null;
  return (
    <div className="keyed">
      <span className="label">{label}</span>
      <article className="paper answer">
        <p>{text}</p>
      </article>
    </div>
  );
}

function Ask({ card, topics, busy, keys, onForward, onSend, onPatch }: CardProps & { card: AskCard }) {
  const { step, phase } = card;
  const check = step.check;
  const mod = useMemo(modifierLabel, []);
  const teach = step.kind === "teach";
  const answer =
    check.kind === "exact" ? (card.outcome?.criterion?.split("\n")[0] ?? null) : (card.outcome?.criterion ?? null);
  const asking = phase === "ask" || phase === "revealed";

  // A custom check is a component in the prompt. Its answer counts while this card is
  // the question being asked, and once.
  const question = useMemo<Question>(
    () => ({
      answered: check.kind !== "custom" || phase === "result",
      answer: (result) => onSend(card.id, { score: result.score, response: result.response }),
    }),
    [card.id, check.kind, onSend, phase],
  );

  const area = useRef<HTMLTextAreaElement>(null);
  // A writing area grows with its text instead of scrolling inside a small box.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height is measured again whenever the text changes
  useEffect(() => {
    if (!area.current) return;
    area.current.style.height = "auto";
    area.current.style.height = `${area.current.scrollHeight}px`;
  }, [card.text]);

  const mark = phase === "result" && card.outcome ? verdict(card.outcome) : null;
  const note = phase === "result" ? scheduleNote(card, topics) : "";

  return (
    <KeysContext.Provider value={keys}>
      <div className="eyebrow">
        <span className="where">
          <span className="title">{step.title}</span>
          <span className="status">{teach ? "Learning" : "Review"}</span>
          {teach ? (
            <span className="pips" role="img" aria-label={`${progressOf(card)} of ${step.passes} correct`}>
              {Array.from({ length: step.passes }, (_, n) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the pips are a fixed row, told apart only by position
                <span key={n} className={n < progressOf(card) ? "pip on" : "pip"} />
              ))}
            </span>
          ) : null}
        </span>
        {step.hasLesson ? (
          <button
            type="button"
            className="text lesson"
            aria-keyshortcuts="Meta+L Control+L"
            aria-expanded={card.lessonOpen}
            onClick={() => onPatch(card.id, { lessonOpen: !card.lessonOpen })}
          >
            {card.lessonOpen ? "Hide lesson " : "Lesson "}
            <Key>{`${mod}L`}</Key>
          </button>
        ) : null}
      </div>

      {card.lessonOpen ? (
        <article className="paper aside-lesson">
          <CourseContent path={step.lessonPath} />
        </article>
      ) : null}

      <QuestionContext.Provider value={question}>
        <div className="prompt">
          <CourseContent path={step.promptPath} />
        </div>
      </QuestionContext.Provider>

      {check.kind === "exact" && phase !== "result" ? (
        <input
          className="line field"
          aria-label="Answer"
          value={card.text}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(event) => onPatch(card.id, { text: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.metaKey && !event.ctrlKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSend(card.id, {});
            }
          }}
        />
      ) : null}

      {check.kind === "self" && phase !== "result" ? (
        <textarea
          ref={area}
          className="writing field"
          aria-label="Answer"
          rows={1}
          value={card.text}
          disabled={phase === "rate"}
          onChange={(event) => onPatch(card.id, { text: event.target.value })}
        />
      ) : null}

      {check.kind === "choice" ? (
        <div className={phase === "result" ? "choices settled" : "choices"} role="group" aria-label="Choices">
          {check.choices.map((option, n) => {
            const right = answer != null && same(option, answer);
            const picked = card.picked != null && same(option, card.picked);
            const settled = phase === "result";
            const classes = [picked && "picked", right && "right", settled && picked && !right && "wrong"]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={option}
                type="button"
                className={classes}
                aria-keyshortcuts={n < 9 ? String(n + 1) : undefined}
                disabled={busy || settled}
                onClick={() => onSend(card.id, { choice: option })}
              >
                {settled ? (
                  <span className="mark" aria-hidden="true">
                    {right ? "✓" : picked ? "✗" : ""}
                  </span>
                ) : n < 9 ? (
                  <Key>{String(n + 1)}</Key>
                ) : null}
                <span>{option}</span>
                {settled && picked ? <span className="label">your pick</span> : null}
                {!settled && right ? <span className="label">answer</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {phase === "result" && check.kind !== "choice" && card.text ? (
        <div className="keyed">
          <span className="label">You wrote</span>
          <p className="echo">{card.text}</p>
        </div>
      ) : null}

      {mark ? (
        <p className={`verdict ${mark.tone} rise`} aria-live="polite">
          {mark.word}
        </p>
      ) : null}

      {phase === "rate" ? (
        <>
          <Labelled label="Criterion" text={card.outcome?.criterion} />
          <p className="quiet ask-rate">How much of the criterion does your answer meet?</p>
          <div className="actions rate">
            {JUDGMENTS.map(({ score, label }, index) => (
              <button
                key={label}
                type="button"
                aria-keyshortcuts={String(index + 1)}
                disabled={busy}
                onClick={() => onSend(card.id, { score })}
              >
                <Key>{String(index + 1)}</Key> {label}
              </button>
            ))}
          </div>
        </>
      ) : null}

      {phase === "revealed" && check.kind !== "choice" ? (
        <Labelled label={check.kind === "self" ? "Criterion" : "Answer"} text={answer} />
      ) : null}
      {phase === "result" && check.kind === "self" ? (
        <Labelled label="Criterion" text={card.outcome?.criterion} />
      ) : null}
      {phase === "result" && check.kind === "exact" && mark?.tone !== "met" ? (
        <Labelled label="Answer" text={answer} />
      ) : null}

      {asking && (check.kind === "exact" || check.kind === "self") ? (
        <div className="actions">
          <button
            type="button"
            className="primary"
            aria-keyshortcuts={check.kind === "self" ? "Meta+Enter Control+Enter" : "Enter"}
            disabled={busy}
            onClick={() => onSend(card.id, {})}
          >
            {check.kind === "self" ? "Compare " : "Check "}
            {check.kind === "self" ? <Key>{mod}</Key> : null}
            <Key>↵</Key>
          </button>
          {phase === "ask" ? (
            <button type="button" className="text" disabled={busy} onClick={() => onSend(card.id, { revealed: true })}>
              {check.kind === "self" ? "Show criterion" : "Show answer"}
            </button>
          ) : null}
        </div>
      ) : null}
      {phase === "ask" && check.kind === "choice" ? (
        <div className="actions">
          <button type="button" className="text" disabled={busy} onClick={() => onSend(card.id, { revealed: true })}>
            Show answer
          </button>
        </div>
      ) : null}

      {note ? <p className="quiet schedule">{note}</p> : null}
      {phase === "result" ? <NextButton label="Next" busy={busy} onClick={onForward} /> : null}
    </KeysContext.Provider>
  );
}
