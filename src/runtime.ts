// The module a course imports as "parameter", as the player specification describes it. It is
// the whole surface between course code and the app, so it is small on purpose: a component
// answers the question it is in, and can ask for the keyboard, and a question's own file
// imports the question elements, `Choice`, `Option`, and `Input`, from `elements.tsx`.

import { createContext, useContext, useEffect, useRef } from "react";
import { Choice, Input, Option } from "./elements";

/** What a question observed: a score from 0 to 1, and what the learner did. */
export interface Result {
  score: number;
  response?: string;
}

/** The question on screen, as a component in it sees it. */
export interface Question {
  /** Answer the question on screen with a result. The first answer counts. */
  answer(result: Result): void;
  /** True once the question has been answered, and always in a lesson, where nothing is asked. */
  answered: boolean;
}

export const QuestionContext = createContext<Question>({ answer() {}, answered: true });

export function useQuestion(): Question {
  return useContext(QuestionContext);
}

/** Gets a key press. Returning true takes the key, and the app does nothing with it. */
// biome-ignore lint/suspicious/noConfusingVoidType: a handler that returns nothing leaves the key to the app
export type KeyHandler = (event: KeyboardEvent) => boolean | void;

export interface Keys {
  /** Listen while the card this component is on is the current one. Returns how to stop. */
  subscribe(handler: KeyHandler): () => void;
}

export const KeysContext = createContext<Keys>({ subscribe: () => () => {} });

/**
 * Get key presses while this component's card is the current one, before the app's own
 * shortcuts. Typing in a text field is never passed on. The pointer and the trackpad need
 * no hook: a component gets those events on its own elements, as on any page.
 */
export function useKeys(handler: KeyHandler): void {
  const keys = useContext(KeysContext);
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => keys.subscribe((event) => latest.current(event)), [keys]);
}

/**
 * What course code receives for `import ... from "parameter"`. `@parameter-org/types` describes
 * that module to a course, and this has to be what it describes.
 */
export const courseModule: typeof import("parameter") = { useQuestion, useKeys, Choice, Option, Input };
