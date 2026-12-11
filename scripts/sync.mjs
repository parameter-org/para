// `npm run sync`: copy what Para takes from the Parameter repository, at the version Cargo
// has pinned for the Parameter crates, so that the crates and these always come from one
// version of the standard:
//
// - the example courses Para ships, into examples/
// - parameter.d.ts, the description of the `parameter` module a course imports, which
//   Para's page implements, into src/parameter.d.ts
// - the rendering cases, into conformance/render, which `npm test` runs against src/mdx.ts
//
// CI fails when the copies here differ from the pinned version.

import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const metadata = JSON.parse(
  execFileSync("cargo", ["metadata", "--format-version", "1"], {
    cwd: here,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "ignore"],
  }),
);
const course = metadata.packages.find((pkg) => pkg.name === "parameter-course");
if (!course) {
  throw new Error("Cargo does not list parameter-course, so the Parameter repository cannot be found");
}
// crates/parameter-course/Cargo.toml, two folders below the repository's root.
const repository = resolve(dirname(course.manifest_path), "..", "..");
const source = join(repository, "examples");
if (!existsSync(source)) {
  throw new Error(`${source} does not exist`);
}
const target = join(here, "examples");
rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
copyFileSync(join(repository, "packages/course/parameter.d.ts"), join(here, "src/parameter.d.ts"));
const render = join(here, "conformance/render");
rmSync(render, { recursive: true, force: true });
cpSync(join(repository, "conformance/render"), render, { recursive: true });
console.log(`copied the example courses, parameter.d.ts, and the rendering cases from ${repository}`);
