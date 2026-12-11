// Compiling a course's bodies, in the dialect the Parameter course format pins: MDX 3,
// with GitHub's Markdown and the TOML header as front matter, and nothing else.
// Parameter's rendering cases check that this gives the HTML the standard says.
//
// A course is checked by its author with `parameter check` before it reaches a player,
// so this does not check it again: a link to a file, which the course format makes an
// error, is the checker's to report.

import { compile } from "@mdx-js/mdx";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";

/**
 * Compile one MDX file of a course to a JavaScript module. The file is compiled whole:
 * its TOML header, between two `+++` lines, is front matter the compiler steps over, so a
 * line number in an error is a line of the file.
 */
export async function compileMdx(source: string): Promise<string> {
  const compiled = await compile(source, {
    jsx: false,
    development: false,
    remarkPlugins: [[remarkFrontmatter, ["toml"]], remarkGfm],
  });
  return String(compiled);
}

/**
 * Whether a link leads out of the app: to the web, or to a mail or phone address. Such a
 * link opens in the person's browser or mail program.
 */
export function leadsOutside(address: string): boolean {
  return /^(https?:\/\/|mailto:|tel:)/i.test(address);
}
