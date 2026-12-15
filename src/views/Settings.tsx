// Settings: how Para looks, how firmly it keeps what you learn, where it keeps things, and
// its keys. Everything starts as the device has it.

import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useEffect, useState } from "react";
import { appSettings, explain, setRetention } from "../api";
import { setTheme, type Theme, theme } from "../theme";
import type { AppSettings } from "../types";

const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const RETENTIONS = [0.8, 0.85, 0.9, 0.93, 0.95, 0.97];

const KEYS: [string, string][] = [
  ["⌘K", "Commands"],
  ["⌘,", "Settings"],
  ["⌘1 to ⌘9", "Go to a course"],
  ["↑ ↓ or J K", "Move between topics"],
  ["↵", "Practise the topic"],
  ["Space", "Open or close its detail"],
  ["1 2 3 4", "Priority"],
  ["L", "Later, or back"],
  ["⇧K", "Already know it"],
  ["⌥↑ ⌥↓", "Move it in Up next"],
  ["G", "New milestone"],
  ["V", "Next view"],
  ["P", "Play the course"],
  ["Esc", "Leave a session"],
];

export function Settings({ onLibraryChanged }: { onLibraryChanged: () => void }) {
  const [app, setApp] = useState<AppSettings | null>(null);
  const [look, setLook] = useState<Theme>(theme);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    appSettings().then(setApp, (reason) => setFailed(explain(reason)));
  }, []);

  const choose = (value: number) =>
    setRetention(value).then(
      () => {
        setApp((current) => (current ? { ...current, retention: value, problem: null } : current));
        // The courses are opened again, to schedule by the new target.
        onLibraryChanged();
      },
      (reason) => setFailed(explain(reason)),
    );

  return (
    <div className="pane">
      <header className="toolbar" data-tauri-drag-region />
      <div className="pane-body settings">
        <h1 className="pane-title">Settings</h1>
        {failed ? <p className="error">{failed}</p> : null}

        <section className="setting-group">
          <h2>Appearance</h2>
          <div className="setting-row">
            <span className="setting-name">Theme</span>
            <div className="segmented" role="radiogroup" aria-label="Theme">
              {THEMES.map((one) => (
                <button
                  key={one.value}
                  type="button"
                  role="radio"
                  aria-checked={look === one.value}
                  className={look === one.value ? "on" : ""}
                  data-theme-choice={one.value}
                  onClick={() => {
                    setTheme(one.value);
                    setLook(one.value);
                  }}
                >
                  {one.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="setting-group">
          <h2>Learning</h2>
          <div className="setting-row">
            <span className="setting-name">
              Retention
              <span className="setting-hint">How likely you are to recall a topic when it comes back</span>
            </span>
            <div className="segmented" role="radiogroup" aria-label="Retention">
              {RETENTIONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={app?.retention != null && Math.abs(app.retention - value) < 0.001}
                  className={app?.retention != null && Math.abs(app.retention - value) < 0.001 ? "on" : ""}
                  onClick={() => void choose(value)}
                >
                  {Math.round(value * 100)}%
                </button>
              ))}
            </div>
          </div>
          {app?.problem ? <p className="error">{app.problem}</p> : null}
          <p className="setting-note">
            Each course can have its own, from its menu, and priority raises it for a topic.
          </p>
        </section>

        <section className="setting-group">
          <h2>Files</h2>
          {app
            ? (
                [
                  ["Your log", app.logDir],
                  ["Your study files", app.studyDir],
                  ["Settings file", app.configFile],
                ] as const
              ).map(([name, path]) => (
                <div key={name} className="setting-row">
                  <span className="setting-name">
                    {name}
                    <span className="setting-hint mono">{path}</span>
                  </span>
                  <button type="button" className="btn" onClick={() => revealItemInDir(path).catch(() => {})}>
                    Show
                  </button>
                </div>
              ))
            : null}
        </section>

        <section className="setting-group">
          <h2>Keys</h2>
          <dl className="keys">
            {KEYS.map(([keys, does]) => (
              <div key={keys}>
                <dt>
                  <kbd>{keys}</kbd>
                </dt>
                <dd>{does}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}
