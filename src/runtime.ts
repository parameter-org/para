// The module a course imports as "parameter", as the Player API describes it. It is the whole surface
// between course code and the app, so it is small on purpose: a question reports a
// result, and a component can ask for the keyboard.

import { createContext, useContext, useEffect, useRef } from "react";

/** What a question observed: a score from 0 to 1, and what the learner did. */
export interface Result {
  score: number;
  response?: string;
}

export interface Attempt {
  /** Report the result of the question on screen. It counts once. */
  submit(result: Result): void;
  /** True once the question has been answered, and in a lesson, where nothing is rated. */
  done: boolean;
}

export const AttemptContext = createContext<Attempt>({ submit() {}, done: true });

export function useAttempt(): Attempt {
  return useContext(AttemptContext);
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
export const courseModule: typeof import("parameter") = { useAttempt, useKeys };
