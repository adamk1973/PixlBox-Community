import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const read = (file) => readFile(file, "utf8");

test("every download includes all server files", async () => {
  const files = new Set(["server.js", "backup.js"]);
  for (const file of files)
    for (const [, name] of (await read(file)).matchAll(
      /"\.\/([\w-]+\.js)"/g,
    ))
      files.add(name);
  assert.ok(files.size > 4);
  for (const list of [
    "Dockerfile",
    ".dockerignore",
    "packaging/windows/build.ps1",
    "packaging/release/zip.sh",
  ]) {
    const names = new Set((await read(list)).match(/[\w-]+\.js\b/g));
    for (const file of files)
      assert.ok(names.has(file), `${list} is missing ${file}`);
  }
});

test("the version, its release notes and the included guide agree", async () => {
  const { version } = JSON.parse(await read("package.json"));
  const lock = JSON.parse(await read("package-lock.json"));
  assert.equal(lock.version, version);
  assert.equal(lock.packages[""].version, version);
  assert.ok((await read("CHANGELOG.md")).includes(`\n## [${version}]`));
  assert.ok((await read("START-HERE.txt")).split(/\r?\n/)[0].endsWith(version));
});

test("workflows only run actions pinned to a commit", async () => {
  const folder = ".github/workflows/";
  for (const file of await readdir(folder))
    for (const [line, action] of (await read(folder + file)).matchAll(
      /uses: (\S+).*/g,
    ))
      if (!action.startsWith("./"))
        assert.match(line, /@[0-9a-f]{40} # v\d/, file);
});

test("staging a draft leaves the tag and registry unpublished", async () => {
  const draft = await read(".github/workflows/release.yml");
  assert.match(draft, /gh release create .*--target "\$GITHUB_SHA" --draft --prerelease/);
  assert.doesNotMatch(draft, /packages: write|git\/refs|skopeo login|gh release edit/);
  const publish = await read(".github/workflows/publish-image.yml");
  assert.match(publish, /workflow_dispatch:/);
  assert.match(publish, /select\(\.draft == false\)/);
  assert.match(publish, /\.head_sha == \$sha/);
  assert.match(publish, /--preserve-digests/);
});

test("the distributed font, icon and ZIP notices match the installed packages", async () => {
  const notices = await read("public/DEPENDENCY-LICENSES.txt");
  const normalize = text => text.replace(/\s+/g, " ").trim();
  for (const name of [
    "@fontsource-variable/dm-sans",
    "@fontsource/dm-serif-text",
    "lucide-react",
    "@zip.js/zip.js",
  ]) {
    const folder = "node_modules/" + name;
    const { version } = JSON.parse(await read(folder + "/package.json"));
    const license = await read(folder + "/LICENSE");
    const block = "---- " + name + " " + version + " ----\n" + license;
    assert.ok(normalize(notices).includes(normalize(block)), name);
  }
});
