# Para

Para is a desktop player for [Parameter](https://github.com/parameter-org/parameter) courses. It opens a course folder, shows a lesson, asks a question, and brings each topic back just before it would be forgotten.

Parameter is the standard: the course format, the log, and the player specification, with the tools for writing courses. Para is one player built on it. It reads and builds courses with Parameter's crates, pinned to one version in `Cargo.toml`, and schedules reviews with its own scheduler, [FSRS](https://github.com/open-spaced-repetition/fsrs-rs) replaying the learner's log, which every Parameter player on the computer shares.

## Run

```
npm install
npm run tauri dev
```

It starts by asking for a course: one of the two that ship with it, or any folder. It remembers the last one.

## Docs

- [Using Para](docs/using.md): keys, labels, retention, and where progress is kept.
- [Scheduling](docs/scheduling.md): how the next question is chosen, and why.
- [The app](docs/app.md): the process, the page, the commands, and how long things take.
- [Limits](docs/limits.md): what is not built.

[AGENTS.md](AGENTS.md) maps the repository, for anyone changing it.

## Licence

Licensed under either of the [Apache License, Version 2.0](LICENSE-APACHE) or the [MIT licence](LICENSE-MIT), at your option. A contribution you submit for inclusion is licensed the same way, with no other terms.
