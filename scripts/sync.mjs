// `npm run sync`: copy what Para takes from the Parameter repository, at the version Cargo
// has pinned for the Parameter crates, so that the crates and these always come from one
// version of the standard:
//
// - the example courses Para ships, into examples/
// - the Player API's conformance course, into conformance/player, which `npm run check:app`
//   opens in the real window
//
// CI fails when the copies here differ from the pinned version. The description of the
// `parameter` module is not copied: it is the package @parameter-org/types.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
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
const player = join(here, "conformance/player");
rmSync(player, { recursive: true, force: true });
cpSync(join(repository, "conformance/player"), player, { recursive: true });
console.log(`copied the example courses and the player conformance course from ${repository}`);
