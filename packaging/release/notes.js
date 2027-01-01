// Print the CHANGELOG.md section for the current version as release notes.
import { readFileSync } from "node:fs";

const read = (file) =>
  readFileSync(new URL("../../" + file, import.meta.url), "utf8");
const { version } = JSON.parse(read("package.json"));
const section = read("CHANGELOG.md")
  .split(/^## /m)
  .find((part) => part.startsWith(`[${version}]`));
if (!section) {
  console.error(`::error::CHANGELOG.md has no section for ${version}.`);
  process.exit(1);
}
console.log(
  section
    .slice(section.indexOf("\n"))
    .replace(/^\[.+\]: .+$/gm, "")
    // Links in the repository do not work on the Releases page.
    .replace(
      /\]\((?!https?:)([^)]+)\)/g,
      `](https://github.com/adamk1973/PixlBox-Community/blob/v${version}/$1)`,
    )
    .trim(),
);
