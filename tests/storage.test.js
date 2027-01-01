import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { clearSnapshots, openStorage } from "../storage.js";
import { archive } from "../server.js";

const front = readFileSync("public/place.jpg");
const back = readFileSync("public/cover.jpg");
const servers = new Map();
function folder(t) {
  const directory = mkdtempSync(join(tmpdir(), "pixlbox-storage-"));
  // Windows refuses to remove an archive that is still open.
  t.after(async () => {
    if (servers.has(directory))
      await new Promise((resolve) => servers.get(directory).close(resolve));
    rmSync(directory, { recursive: true, force: true, maxRetries: 4 });
  });
  return directory;
}
// The single-table file written by the v0.1.0-alpha.1 release.
function alpha(directory, count = 3) {
  const file = join(directory, "pixlbox.sqlite");
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE IF NOT EXISTS prints (id TEXT PRIMARY KEY, title TEXT NOT NULL, taken TEXT NOT NULL, notes TEXT NOT NULL, original BLOB NOT NULL, scan BLOB NOT NULL, thumb BLOB NOT NULL, back BLOB, version INTEGER NOT NULL DEFAULT 1) STRICT",
  );
  for (const column of [
    "removed INTEGER NOT NULL DEFAULT 0",
    "faces TEXT NOT NULL DEFAULT '[]'",
    "importHash TEXT",
  ])
    db.exec("ALTER TABLE prints ADD COLUMN " + column);
  db.exec("CREATE UNIQUE INDEX bulk_original ON prints(importHash)");
  const save = db.prepare(
    "INSERT INTO prints(id,title,taken,notes,original,scan,thumb,back,version,removed,importHash) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
  );
  const ids = [];
  for (let n = 0; n < count; n++) {
    const id = crypto.randomUUID();
    ids.push(id);
    save.run(
      id,
      "Print " + n,
      "1940",
      "Note " + n,
      front,
      back,
      front,
      n % 2 ? back : null,
      n + 1,
      Number(n === 2),
      n ? "hash" + n : null,
    );
  }
  db.close();
  return { file, ids };
}
function complete({ upgrade }) {
  for (;;) {
    const result = upgrade.step();
    if (result) return result;
  }
}
function verify(db, ids) {
  const rows = db.prepare("SELECT * FROM prints ORDER BY rowid").all();
  assert.deepEqual(
    rows.map((r) => r.id),
    ids,
  );
  assert.deepEqual(
    { ...rows[2], id: 0 },
    {
      id: 0,
      title: "Print 2",
      taken: "1940",
      notes: "Note 2",
      version: 3,
      removed: 1,
      faces: "[]",
      importHash: "hash2",
    },
  );
  const photo = (id, kind) =>
    db
      .prepare("SELECT bytes FROM photos WHERE print=? AND kind=?")
      .get(id, kind)?.bytes;
  for (const [i, id] of ids.entries()) {
    assert.ok(front.equals(photo(id, "original")));
    assert.ok(back.equals(photo(id, "scan")));
    assert.ok(front.equals(photo(id, "thumb")));
    assert.equal(!!photo(id, "back"), !!(i % 2));
  }
}

test("an alpha archive moves to separate photo storage and the earlier file stays identical", (t) => {
  const directory = folder(t);
  const { file, ids } = alpha(directory);
  const before = readFileSync(file);
  const { db, recovery } = complete(openStorage(directory));
  verify(db, ids);
  db.close();
  assert.ok(readFileSync(join(directory, recovery)).equals(before));
  const again = openStorage(directory);
  assert.equal(again.recovery, undefined);
  verify(again.db, ids);
  again.db.close();
  assert.deepEqual(readdirSync(directory).sort(), [
    "Restore points",
    "pixlbox.sqlite",
  ]);
});

test("a stopped update starts over and a crash between renames is finished", (t) => {
  const directory = folder(t);
  const { file, ids } = alpha(directory);
  const before = readFileSync(file);
  const { upgrade } = openStorage(directory);
  upgrade.step();
  upgrade.cancel();
  assert.deepEqual(readdirSync(directory).sort(), [
    "Restore points",
    "pixlbox.sqlite",
  ]);
  assert.ok(readFileSync(file).equals(before));
  writeFileSync(join(directory, "pixlbox.upgrade.sqlite"), "partial");
  const { db } = complete(openStorage(directory));
  db.close();
  // The live name is missing only between the last two renames.
  renameSync(file, join(directory, "pixlbox.upgraded.sqlite"));
  const resumed = openStorage(directory);
  verify(resumed.db, ids);
  resumed.db.close();
  assert.ok(!existsSync(join(directory, "pixlbox.upgraded.sqlite")));
});

test("archives from a newer version and unrelated files are left alone", (t) => {
  for (const sql of [
    "CREATE TABLE prints(id TEXT); PRAGMA user_version=99",
    "CREATE TABLE other(id TEXT)",
  ]) {
    const directory = folder(t);
    const file = join(directory, "pixlbox.sqlite");
    const db = new DatabaseSync(file);
    db.exec(sql);
    db.close();
    const before = readFileSync(file);
    assert.throws(() => openStorage(directory), /newer PixlBox|not a PixlBox/);
    assert.ok(readFileSync(file).equals(before));
  }
});

test("startup clears stranded private copies and leaves a live backup alone", (t) => {
  const directory = folder(t);
  const old = new Date(Date.now() - 2 * 3_600_000);
  const make = (name, date) => {
    const path = join(directory, name);
    mkdirSync(path);
    writeFileSync(join(path, "pixlbox.sqlite"), "private");
    if (date) utimesSync(path, date, date);
    return path;
  };
  const gone = [
    make(".snapshot-abc123", old),
    make(".snapshot-" + process.pid + "-abc123"),
    make(".snapshot-99999999-abc123"),
  ];
  const kept = [
    make(".snapshot-abc124"),
    make(".snapshot-" + process.ppid + "-abc123"),
    make("Restore points", old),
  ];
  clearSnapshots(directory);
  assert.deepEqual(gone.map(existsSync), [false, false, false]);
  assert.deepEqual(kept.map(existsSync), [true, true, true]);
});

test("the server reports update progress, then returns deleted space to the disk", async (t) => {
  const directory = folder(t);
  const { file, ids } = alpha(directory, 60);
  const size = statSync(file).size;
  const server = archive({ directory }).listen(0, "127.0.0.1");
  await once(server, "listening");
  servers.set(directory, server);
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const post = (path, body) =>
    fetch(base + path, { method: "POST", headers: { "X-PixlBox": "1" }, body });
  const catalog = await (await fetch(base + "prints")).json();
  assert.match(catalog.recovery, /^Restore points\/Before update /);
  assert.equal(catalog.prints.length, 60);
  assert.equal(catalog.prints[0].id, ids.at(-1));
  for (const { id, version, removed } of catalog.prints.slice(0, 50))
    if (!removed) await post("prints/" + id + "/trash", String(version));
  const { prints } = await (await fetch(base + "prints")).json();
  const reviewed = prints
    .filter((p) => p.removed)
    .map(({ id, version }) => ({ id, version }));
  const result = await post("trash/empty", JSON.stringify(reviewed));
  assert.deepEqual(await result.json(), { deleted: reviewed.length });
  const deadline = Date.now() + 8000;
  while (statSync(file).size > size / 3 && Date.now() < deadline)
    await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(statSync(file).size < size / 3);
});

test("prints saved by hand in an earlier version are recognized by a folder import", async (t) => {
  const directory = folder(t);
  const { ids } = alpha(directory, 1);
  const server = archive({ directory }).listen(0, "127.0.0.1");
  await once(server, "listening");
  servers.set(directory, server);
  const body = new FormData();
  for (const [key, value] of Object.entries({
    id: crypto.randomUUID(),
    title: "Again",
    taken: "",
    notes: "",
    bulk: "1",
  }))
    body.set(key, value);
  for (const key of ["original", "scan", "thumb"])
    body.set(key, new Blob([front]));
  const response = await fetch(
    "http://127.0.0.1:" + server.address().port + "/api/prints",
    { method: "POST", headers: { "X-PixlBox": "1" }, body },
  );
  assert.deepEqual(await response.json(), { duplicate: true, id: ids[0] });
});

test("a damaged archive file is reported without being touched", async (t) => {
  const directory = folder(t);
  const file = join(directory, "pixlbox.sqlite");
  writeFileSync(file, "not a database".repeat(400));
  const before = readFileSync(file);
  const server = archive({ directory }).listen(0, "127.0.0.1");
  await once(server, "listening");
  servers.set(directory, server);
  const response = await fetch(
    "http://127.0.0.1:" + server.address().port + "/api/prints",
  );
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /may be damaged/);
  assert.ok(readFileSync(file).equals(before));
});
