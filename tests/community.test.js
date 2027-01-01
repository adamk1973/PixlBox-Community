import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { once } from "node:events";
import { archive } from "../server.js";
import { snapshot } from "../backup.js";
import { matchFaces } from "../src/match.js";
import {
  dateFromFolders,
  looksPaired,
  planImport,
  exportPrints,
  sidecar,
} from "../src/transfer.js";

test("folder pairs respect directories, and lone backs and ambiguous matches stay out", () => {
  const files = [
    "x/Lake_A.JPG",
    "x/Lake_b.jpg",
    "y/Lake.jpg",
    "y/Lake_back.png",
    "y/Fair_back.png",
    "z/Scan.jpg",
    "z/Scan_front.jpg",
    "z/.hidden.jpg",
    "z/paper.txt",
    "z/dog.jpg",
  ].map((webkitRelativePath) => ({ webkitRelativePath }));
  const { items, warnings } = planImport(files);
  assert.deepEqual(
    items.map((x) => [x.title, x.back?.webkitRelativePath]),
    [
      ["Lake", "x/Lake_b.jpg"],
      ["Lake", "y/Lake_back.png"],
      ["dog", undefined],
    ],
  );
  assert.deepEqual(warnings, [
    "z/.hidden.jpg · hidden file or folder",
    "z/paper.txt · not a JPEG, PNG or WebP photo",
    "y/fair · no matching front",
    "z/scan · ambiguous pair",
  ]);
});
test("a folder without usable photos says why, and system files are not listed", () => {
  const { items, warnings } = planImport(
    [
      "Box/IMG_1.HEIC",
      "Box/old.tif",
      "Box/.DS_Store",
      "Box/Thumbs.db",
      "Box/desktop.ini",
      "Box/._IMG_1.jpg",
    ].map((webkitRelativePath) => ({ webkitRelativePath })),
  );
  assert.deepEqual(items, []);
  assert.deepEqual(warnings, [
    "Box/IMG_1.HEIC · HEIC file, convert it to JPEG first",
    "Box/old.tif · TIF file, convert it to JPEG first",
  ]);
  const names = (...list) => list.map((name) => ({ name }));
  assert.ok(looksPaired(names("Fair.jpg", "Fair_a.jpg", "Fair_b.jpg")));
  assert.ok(!looksPaired(names("Fair.jpg", "Lake.jpg")));
});
test("folder names suggest a date, but file names and scan days do not", () => {
  for (const [path, date] of [
    ["1978 Christmas/", "Christmas 1978"],
    ["Photos/1978 Christmas/", "Christmas 1978"],
    ["Summer '78/", "Summer 1978"],
    ["1970s/Fair 1974/", "1974"],
    ["1970s/Fair/", "1970s"],
    ["1975-1979/", "1975-1979"],
    ["1978_07_04 Picnic/", "1978-07-04"],
    ["Scandinavia 1978/", "1978"],
    ["Scans 2024/", ""],
    ["1965 and 1971/", ""],
    ["Plans 2999/", ""],
    ["Family/", ""],
    ["", ""],
  ])
    assert.equal(dateFromFolders(path), date, path);
  const { items } = planImport([
    { webkitRelativePath: "1978 Christmas/Tree_front.jpg" },
    { webkitRelativePath: "1978 Christmas/Tree_back.jpg" },
    { webkitRelativePath: "Box 3/Fair 1941.jpg" },
  ]);
  assert.deepEqual(
    items.map((item) => item.taken),
    ["Christmas 1978", ""],
  );
});
test("Epson FastFoto sets keep the original, its enhanced copy and the back together", () => {
  const plan = (...names) =>
    planImport(names.map((name) => ({ name }))).items.map((x) => [
      x.title,
      x.file.name,
      x.enhanced?.name,
      x.back?.name,
    ]);
  const set = ["Box_0001.jpg", "Box_0001_a.jpg", "Box_0001_b.jpg"];
  assert.deepEqual(plan(...set), [["Box_0001", ...set]]);
  assert.deepEqual(plan(...set.toReversed()), [["Box_0001", ...set]]);
  assert.deepEqual(plan("Lake.jpg", "Lake_a.jpg"), [
    ["Lake", "Lake.jpg", "Lake_a.jpg", undefined],
  ]);
  assert.deepEqual(plan("Lake_a.jpg", "Lake_b.jpg"), [
    ["Lake", "Lake_a.jpg", undefined, "Lake_b.jpg"],
  ]);
  for (const mixed of [
    ["Lake.jpg", "Lake.png", "Lake_a.jpg"],
    ["Lake_front.jpg", "Lake_a.jpg"],
    ["Lake.jpg", "Lake_a.jpg", "Lake_a.png"],
  ])
    assert.deepEqual(plan(...mixed), []);
});
test("Immich export pairs JPEG and PNG with escaped XMP. A failed write cannot report a completed print.", async () => {
  const p = {
    id: "mock",
    title: "A & B",
    taken: "1941",
    people: "Jo <Joe>",
    notes: "April & May",
    hasBack: true,
    version: 1,
  };
  const contents = new Map(),
    progress = [];
  const folder = {
    keys: () => [],
    getFileHandle: async (name) => ({
      createWritable: async () => ({
        write: async (data) => contents.set(name, data),
        close: async () => {},
      }),
    }),
  };
  const root = { getDirectoryHandle: async () => folder };
  const fetchImage = async (url) =>
    new Response(
      new Blob(["fixture"], {
        type: url.includes("back") ? "image/png" : "image/jpeg",
      }),
    );
  await exportPrints(root, [p], (n) => progress.push(n), fetchImage);
  assert.deepEqual(
    [...contents.keys()],
    [
      "mock_front.jpg.xmp",
      "mock_front.jpg",
      "mock_back.png.xmp",
      "mock_back.png",
    ],
  );
  assert.match(
    contents.get("mock_back.png.xmp"),
    /A &amp; B \(back\)\n1941\nJo &lt;Joe&gt;\nApril &amp; May/,
  );
  assert.deepEqual(progress, [1]);
  assert.ok(!sidecar(p, "scan").includes("descriptor"));
  await assert.rejects(
    exportPrints(
      root,
      [p],
      (n) => progress.push(n),
      async () => new Response("", { status: 409 }),
    ),
    /changed/,
  );
  assert.deepEqual(progress, [1]);
});
test("match a named example locally and avoid confidently naming ambiguous matches", () => {
  const descriptor = Array(128).fill(0);
  const known = [{ person: "Example", descriptor }];
  assert.equal(matchFaces([{ descriptor }], known)[0].group, "Example");
  assert.equal(
    matchFaces([{ descriptor }], [...known, { person: "Other", descriptor }])[0]
      .group,
    undefined,
  );
  assert.equal(
    matchFaces([{ descriptor: Array(128).fill(1) }], known)[0].group,
    undefined,
  );
});
test("upgrade an existing print, test local model separation and back up a running archive", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-upgrade-"));
  const db = new DatabaseSync(join(directory, "pixlbox.sqlite"));
  db.exec(
    "CREATE TABLE prints(id TEXT PRIMARY KEY,title TEXT,taken TEXT,notes TEXT,original BLOB,scan BLOB,thumb BLOB,back BLOB,version INTEGER DEFAULT 1) STRICT",
  );
  const original = await readFile("public/cover.jpg"),
    id = crypto.randomUUID();
  db.prepare(
    "INSERT INTO prints(id,title,taken,notes,original,scan,thumb) VALUES(?,?,?,?,?,?,?)",
  ).run(id, "Legacy", "1941", "test", original, original, original);
  db.close();
  const calls = [];
  const server = archive({
    directory,
    key: "never-pass-this",
    model: "vision:local",
    send: async (url, opts) => {
      calls.push({ url, opts });
      if (calls.length === 1) throw new Error("Provider failure");
      return Response.json({ response: "  Note  ", done: true });
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const catalog = await (await fetch(base + "prints")).json();
  assert.equal(catalog.prints[0].title, "Legacy");
  assert.equal(catalog.ollama, "vision:local");
  const post = () =>
    fetch(base + "ollama", {
      method: "POST",
      headers: { "X-PixlBox": "1", "Content-Type": "image/jpeg" },
      body: original,
    });
  assert.equal((await post()).status, 502);
  assert.deepEqual(await (await post()).json(), { text: "Note" });
  for (const { url, opts } of calls) {
    assert.equal(url, "http://127.0.0.1:11434/api/generate");
    assert.equal(opts.headers.Authorization, undefined);
    assert.equal(JSON.parse(opts.body).images[0], original.toString("base64"));
  }
  const backup = await snapshot(directory, join(directory, "copies"));
  const check = new DatabaseSync(backup, { readOnly: true });
  try {
    assert.deepEqual(
      Buffer.from(
        check
          .prepare("SELECT bytes AS original FROM photos WHERE kind='original'")
          .get().original,
      ),
      original,
    );
  } finally {
    check.close();
  }
});
