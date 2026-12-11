// Compiling MDX off the page's thread, so that opening a large course never stops the
// window from drawing. The page sends `{ id, source }` and gets back `{ id, code }` or
// `{ id, error }`.

import { compileMdx } from "./mdx";

export interface Request {
  id: number;
  source: string;
}

export type Response = { id: number; code: string } | { id: number; error: string };

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id, source } = event.data;
  let reply: Response;
  try {
    reply = { id, code: await compileMdx(source) };
  } catch (reason) {
    reply = { id, error: reason instanceof Error ? reason.message : String(reason) };
  }
  self.postMessage(reply);
};
