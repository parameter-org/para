# Para

A desktop player for Parameter courses: Tauri v2, a React page, and Rust that schedules with FSRS. This file is the map for anyone, person or agent, about to change the repository.

## What Para owns, and what it does not

Para is one player of the [Parameter](https://github.com/parameter-org/parameter) standard. The standard owns the course format, the log, and the player specification, and the crates that implement them. Para owns everything a player is free to choose: the window, the scheduler, keys, layout, and settings.

- **The Parameter crates come in pinned.** `parameter-course` reads and checks a course, `parameter-compiler` builds it, and `parameter-log` finds, writes, merges, and joins the log. `Cargo.toml` pins them to one version of the standard. The pin is a release tag, `v<version>`, the one version of Parameter. To move to a newer one, change the tag in `Cargo.toml` and the version in `@parameter-org/types`'s address in `package.json` together, run `npm run sync`, and run every check.
- **What Para takes from the standard as files, `npm run sync` copies** from the pinned version: the example courses it ships, and the player conformance course. Do not edit those copies. The description of the `parameter` module a course imports, which `src/runtime.ts` implements, is the package `@parameter-org/types`, installed from the Parameter repository's releases: its major version is the player specification's.
- **Para builds a course with Parameter's builder**, `parameter-compiler`, in the app's process: MDX, components, and imports, the same build `parameter check` tests. The page compiles nothing; it loads the modules the process serves.
- **The scheduler is Para's,** and not part of the standard. Do not move scheduling ideas into the course format.

## Where things are

| Path | What it is |
| --- | --- |
| `crates/para-study` | The scheduler: the graph, FSRS replay, learned and due, the next question, and `Session`, a loaded course and its log. |
| `crates/para-study/tests/graph_stress.rs` | Simulated learners against the scheduler. |
| `crates/para-study/examples/bench.rs` | The benchmark. |
| `src-tauri/src` | The app's process: `commands.rs`, `protocol.rs` for the `course://` scheme, `settings.rs`, and `wire.rs`, Para's copies of the values from the Parameter crates that the page receives. |
| `src` | The page: `App.tsx` for the chooser, `Session.tsx` for the cards, `course.ts` and `content.tsx` for building and showing a body, `runtime.ts` for the `parameter` module, `elements.tsx` for the question elements `Choice`, `Option`, and `Input`, `links.ts` for opening links, `app.css` and `tokens.css` for the look, `smoke.ts` for the self-check. |
| `src/bindings` | TypeScript types written by `cargo test` from the Rust types. Do not edit by hand. |
| `examples`, `conformance/player` | Copies from the pinned Parameter version, written by `npm run sync`: the example courses, with `examples/VERSION`, the commit they came from, which the log records as their version, and the player conformance course that `npm run check:app` opens. |
| `docs` | Using Para, scheduling, the app, and limits. |

## Checks

Run all of these before saying a change is done.

```
cargo test --workspace                         the scheduler and the app's process; also rewrites src/bindings
cargo clippy --workspace --all-targets -- -D warnings
cargo fmt --check
npm run lint
npm run check                                  the page's types
npm test                                       the page's own logic
npm run sync                                   then `git diff examples` must be empty
npm run check:app                              starts the real window, studies one question, runs the player conformance lessons, prints SMOKE PASS or SMOKE FAIL
```

`npm run check:app` is the only check of the real window. A change to the page, the commands, or the course scheme is not verified without it. `cargo run --release -p para-study --example bench` times opening, building, and answering.

## Decisions already made

- **Para depends on the standard, never the reverse.** Nothing Para needs goes into Parameter unless every player would need it.
- **The scheduler is deterministic, and memory is FSRS's alone.** Do not add a formula for memory or a random source.
- **Progress is kept under a course's source,** in Para's data folder, and never in the course folder.
- **Course code is fully trusted.** There is no sandbox, on purpose.

## Writing the docs

Plain declarative sentences. Say what a thing does, then why. One rule, one page. A thing that is not built goes in `docs/limits.md` and nowhere else.
