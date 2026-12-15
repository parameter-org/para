import * as React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { watchLinks } from "./links";
import { applyTheme } from "./theme";
import "./app.css";
import "./mathml.css";

/** What went wrong, on screen, when the app itself throws: never a blank window. */
class Crash extends React.Component<{ children: React.ReactNode }, { failed: string | null }> {
  state = { failed: null as string | null };
  static getDerivedStateFromError(reason: unknown) {
    return { failed: reason instanceof Error ? `${reason.message}\n\n${reason.stack ?? ""}` : String(reason) };
  }
  render() {
    if (this.state.failed == null) return this.props.children;
    return (
      <div className="banner crash" role="alert">
        <strong>Para hit a problem it could not recover from.</strong>
        <pre>{this.state.failed}</pre>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}

const root = document.querySelector<HTMLElement>(".app");
if (!root) throw new Error("index.html has no .app element.");
watchLinks();
applyTheme();
createRoot(root).render(
  <Crash>
    <App />
  </Crash>,
);
