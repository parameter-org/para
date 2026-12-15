// The study session: a column of cards, read top to bottom. A lesson, then a question,
// then its verdict, and the scheduler's next piece below that. The column scrolls the
// way any page does, so a lesson taller than the window is simply scrolled. Moving on
// brings the next card to the top.
//
// Input is deliberately small. Enter moves on. A digit picks an option. The platform key
// with L shows the lesson. Everything else is left to the page: arrows and
// the trackpad scroll, and a component in a lesson or a question gets the pointer on its
// own elements and can ask for the keyboard with `useKeys`.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { explain, loadStep, recordLesson, submitAnswer } from "./api";
import { type AskCard, type Card, cardsFor, progressOf, scheduleNote, verdict } from "./cards";
import { CourseContent } from "./content";
import { type Asking, AskingContext } from "./elements";
import { type KeyHandler, type Keys, KeysContext, type Question, QuestionContext } from "./runtime";
import { choiceForKey, dueIn, modifierLabel } from "./text";
import type { CourseStep, CourseView, TopicCard } from "./types";

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  // A radio button or a checkbox takes a key, and is not typed into.
  if (target instanceof HTMLInputElement && ["radio", "checkbox", "button", "submit", "range"].includes(target.type)) {
    return false;
  }
  return (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && !target.disabled;
}

export interface SessionProps {
  /** Every open course, for the schedule a card says its answer leads to. */
  courses: CourseView[];
  /** How many topics the queue held when the session started: the length of the bar. */
  planned: number;
  /** Leave the session. */
  onHome: () => void;
  /** Called after each logged answer, to re-read the course. */
  onLogged: () => Promise<void>;
}

/** What a reply adds to the text on the card: a reveal, an option, or a component's result. */
interface Send {
  revealed?: boolean;
  choice?: number;
  score?: number;
  response?: string;
}

export function Session({ courses, planned, onLogged, onHome }: SessionProps) {
  const [cards, setCards] = useState<Card[]>([]);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // What the handlers below read. They are attached once and must see the latest state.
  const live = useRef({ cards, at, busy });
  const home = useRef(onHome);
  home.current = onHome;
  live.current = { cards, at, busy };
  // Fetched while the verdict is up, so moving on does not wait on the round trip.
  const upcoming = useRef<Promise<CourseStep | null> | null>(null);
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
    // Scroll the column, and only the column: scrolling the card into view would move
    // the whole page with it, and the bar above it out of the window.
    const el = elements.current.get(currentId);
    const column = el?.parentElement;
    if (el && column) column.scrollTo({ top: el.offsetTop - column.offsetTop, behavior: "smooth" });
  }, [currentId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new phase can bring a new field to put the caret in
  useEffect(() => {
    if (!currentId) return;
    const card = elements.current.get(currentId);
    const field = card?.querySelector<HTMLElement>(".field:not(:disabled)");
    // A field takes the caret; otherwise the column takes the keyboard, so the arrows and
    // Space scroll the card as they would any page.
    if (field) field.focus({ preventScroll: true });
    else if (!card?.contains(document.activeElement)) card?.parentElement?.focus({ preventScroll: true });
  }, [currentId, currentPhase]);

  const forward = useCallback(async () => {
    const { cards, at, busy } = live.current;
    if (busy) return;
    const leaving = cards[at];
    if (leaving?.kind === "lesson" && lessonShownAt.current != null) {
      const seconds = (performance.now() - lessonShownAt.current) / 1000;
      lessonShownAt.current = null;
      recordLesson(leaving.step.course, leaving.step.topic, Math.round(seconds * 10) / 10).catch((reason) =>
        setError(explain(reason)),
      );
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
      if (extra.choice != null) patch(id, { picked: extra.choice });
      setBusy(true);
      setError(null);
      try {
        const outcome = await submitAnswer(card.step.course, {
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
      // It takes the key the way any page does, with `preventDefault()`.
      if (!inField && !withMod && !event.defaultPrevented) {
        for (const handler of handlers.current.get(card.id) ?? []) {
          handler(event);
          if (event.defaultPrevented) {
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
        }
        return;
      }
      if (inField) return;
      // A focused button answers to Enter and Space by itself.
      if (event.target instanceof HTMLButtonElement && (event.key === "Enter" || event.key === " ")) return;

      if (event.key === "Enter" && card.kind === "empty") {
        event.preventDefault();
        home.current();
        return;
      }
      if (event.key === "Enter" && (card.kind === "lesson" || (card.kind === "ask" && card.phase === "result"))) {
        event.preventDefault();
        void forward();
        return;
      }
      if (card.kind !== "ask" || card.phase === "result") return;
      if (card.step.check.kind === "choice") {
        const choice = choiceForKey(event.key, card.step.check.options.length);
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

  // What this session has done: answers logged, and how many passed.
  const answered = cards.filter((card) => card.kind === "ask" && card.phase === "result" && card.outcome?.logged);
  const right = answered.filter((card) => card.kind === "ask" && card.outcome?.passed).length;
  const done = cards[at]?.kind === "empty";
  const fraction = done ? 1 : planned > 0 ? Math.min(0.95, answered.length / planned) : 0;
  const summary = { answered: answered.length, right };

  return (
    <>
      <div className="session-bar">
        <button type="button" className="link" data-home onClick={onHome} title="Back to Home (Escape)">
          ← Home
        </button>
        <span
          className="session-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(fraction * 100)}
        >
          <span style={{ width: `${fraction * 100}%` }} />
        </span>
        <span className="session-count">{answered.length ? `${answered.length} answered` : ""}</span>
      </div>
      <main className="study" aria-label="Study" tabIndex={-1}>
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
                courses={courses}
                summary={summary}
                onHome={onHome}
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
    </>
  );
}

interface CardProps {
  card: Card;
  courses: CourseView[];
  /** This session's answers so far, for the card at its end. */
  summary: { answered: number; right: number };
  onHome: () => void;
  busy: boolean;
  keys: Keys;
  onForward: () => void;
  onSend: (id: string, extra: Send) => void;
  onPatch: (id: string, change: Partial<AskCard>) => void;
}

function CardView(props: CardProps) {
  const { card, courses, busy, onForward } = props;
  if (card.kind === "empty") {
    const topics = courses.flatMap((course) => course.topics);
    const learned = topics.filter((topic) => topic.dueInDays != null).length;
    const waits = topics.map((topic) => topic.dueInDays).filter((wait): wait is number => wait != null && wait > 0);
    const { answered, right } = props.summary;
    return (
      <div className="done">
        <h1 className="done-title">{answered ? "Done for now" : "Nothing to ask right now"}</h1>
        {answered ? (
          <dl className="done-numbers">
            <div>
              <dt>Answered</dt>
              <dd>{answered}</dd>
            </div>
            <div>
              <dt>Right</dt>
              <dd>{Math.round((right / answered) * 100)}%</dd>
            </div>
            <div>
              <dt>Learned</dt>
              <dd>
                {learned}
                <small> of {topics.length}</small>
              </dd>
            </div>
          </dl>
        ) : null}
        <p className="quiet">
          {waits.length
            ? `The next review is ${dueIn(Math.min(...waits))}.`
            : "Every topic is waiting on what it requires."}
        </p>
        <div className="actions">
          <button type="button" className="primary" onClick={props.onHome}>
            Back to Home <Key>↵</Key>
          </button>
        </div>
      </div>
    );
  }
  if (card.kind === "lesson") {
    return (
      <KeysContext.Provider value={props.keys}>
        <div className="eyebrow">
          <span className="where">
            {courses.length > 1 ? <span className="course-name">{card.step.courseTitle}</span> : null}
            <span className="status">Lesson</span>
          </span>
        </div>
        <h1 className="prompt">{card.step.title}</h1>
        <article className="paper">
          <CourseContent course={card.step.course} path={card.step.lessonPath} />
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

function Ask({ card, courses, busy, keys, onForward, onSend, onPatch }: CardProps & { card: AskCard }) {
  const { step, phase } = card;
  const check = step.check;
  const mod = useMemo(modifierLabel, []);
  const teach = step.kind === "teach";
  const answer = card.outcome?.answer ?? null;
  const asking = phase === "ask" || phase === "revealed";

  // A component of the course's own answers the question while this card is the
  // question being asked, and once.
  const question = useMemo<Question>(
    () => ({
      answered: check.kind !== "custom" || phase === "result",
      answer: (result) => onSend(card.id, { score: result.score, response: result.response }),
    }),
    [card.id, check.kind, onSend, phase],
  );

  // What the question's elements, `<Choice>` and `<Input>`, draw from and answer through.
  const elements = useMemo<Asking>(
    () => ({
      open: asking,
      settled: phase === "result",
      busy,
      picked: card.picked,
      text: card.text,
      setText: (text) => onPatch(card.id, { text }),
      pick: (choice) => onSend(card.id, { choice }),
      submit: () => onSend(card.id, {}),
    }),
    [asking, busy, card.id, card.picked, card.text, onPatch, onSend, phase],
  );

  const mark = phase === "result" && card.outcome ? verdict(card.outcome) : null;
  const topics: TopicCard[] = courses.find((course) => course.id === step.course)?.topics ?? [];
  const note = phase === "result" ? scheduleNote(card, topics) : "";

  return (
    <KeysContext.Provider value={keys}>
      <div className="eyebrow">
        <span className="where">
          {courses.length > 1 ? <span className="course-name">{step.courseTitle}</span> : null}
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
          <CourseContent course={step.course} path={step.lessonPath} />
        </article>
      ) : null}

      <QuestionContext.Provider value={question}>
        <AskingContext.Provider value={elements}>
          <div className="prompt">
            <CourseContent course={step.course} path={step.promptPath} />
          </div>
        </AskingContext.Provider>
      </QuestionContext.Provider>

      {mark ? (
        <p className={`verdict ${mark.tone} rise`} aria-live="polite">
          {mark.word}
        </p>
      ) : null}

      {phase === "revealed" && check.kind === "input" ? <Labelled label="Answer" text={answer} /> : null}
      {phase === "result" && check.kind === "input" && mark?.tone !== "met" ? (
        <Labelled label="Answer" text={answer} />
      ) : null}

      {asking && check.kind !== "custom" ? (
        <div className="actions">
          {check.kind === "input" ? (
            <button
              type="button"
              className="primary"
              aria-keyshortcuts="Enter"
              disabled={busy}
              onClick={() => onSend(card.id, {})}
            >
              Check <Key>↵</Key>
            </button>
          ) : null}
          {phase === "ask" ? (
            <button type="button" className="text" disabled={busy} onClick={() => onSend(card.id, { revealed: true })}>
              Show answer
            </button>
          ) : null}
        </div>
      ) : null}
      {phase === "revealed" && check.kind === "choice" ? <Labelled label="Answer" text={answer} /> : null}

      {note ? <p className="quiet schedule">{note}</p> : null}
      {phase === "result" ? <NextButton label="Next" busy={busy} onClick={onForward} /> : null}
    </KeysContext.Provider>
  );
}
