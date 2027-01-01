import { existsSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { snapshot } from "../backup.js";
import { archive } from "../server.js";

const photo = await readFile("public/place.jpg");
const back = await readFile("public/outing.jpg");

async function fixture(t, options) {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-backups-"));
  const server = archive({ directory, ...options }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true, maxRetries: 4 });
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const get = (path) => fetch(base + path);
  const post = (path, body, action = "") =>
    fetch(base + path, {
      method: "POST",
      headers: { "X-PixlBox": "1", "X-Backup-Action": action },
      body,
    });
  const add = async (title) => {
    const data = new FormData(),
      id = crypto.randomUUID();
    for (const [key, value] of Object.entries({
      id,
      title,
      notes: "A weekend away",
      taken: "1940",
    }))
      data.set(key, value);
    for (const key of ["original", "scan", "thumb", "back"])
      data.set(
        key,
        new Blob([key === "back" ? back : photo], { type: "image/jpeg" }),
      );
    assert.equal((await post("prints", data)).status, 200);
    return id;
  };
  const capture = async () => {
    const ticket = await (await post("backup")).json();
    const url = "backup/" + ticket.id;
    const result = await get(url);
    assert.equal(result.status, 200);
    assert.match(
      result.headers.get("content-disposition"),
      /^attachment;.+\.sqlite"/,
    );
    const bytes = Buffer.from(await result.arrayBuffer());
    assert.equal(bytes.length, ticket.size);
    assert.equal((await get(url)).status, 409);
    return bytes;
  };
  const review = async (bytes) => {
    const response = await post("backup/review", bytes);
    assert.equal(response.status, 200);
    return response.json();
  };
  const catalog = async () => (await (await get("prints")).json()).prints;
  return { base, directory, post, get, add, capture, review, catalog };
}

test("SQLite restore replaces the archive only after review and keeps a recovery copy", async (t) => {
  const { directory, post, get, add, capture, review, catalog } =
    await fixture(t);
  const id = await add("At the fair");
  const deleted = await add("Summer");
  assert.equal((await post("prints/" + deleted + "/trash", "1")).status, 200);
  const bytes = await capture();
  await add("Later");
  const preview = await review(bytes);
  assert.equal(preview.active, 1);
  assert.equal(preview.trash, 1);
  assert.equal(preview.current, 3);
  assert.equal((await catalog()).length, 3);
  const path = "backup/" + preview.id;
  const applied = await post(path, undefined, "replace");
  assert.equal(applied.status, 200);
  const { recovery } = await applied.json();
  const copy = new DatabaseSync(join(directory, recovery), { readOnly: true });
  try {
    assert.equal(copy.prepare("SELECT count(*) AS n FROM prints").get().n, 3);
  } finally {
    copy.close();
  }
  assert.equal((await catalog()).length, 2);
  assert.equal((await post(path, undefined, "replace")).status, 409);
  assert.equal((await post("prints/" + id + "/trash", "1")).status, 409);
  for (const [part, expected] of [
    ["original", photo],
    ["back", back],
  ]) {
    const saved = await get("prints/" + id + "/" + part);
    assert.deepEqual(Buffer.from(await saved.arrayBuffer()), expected);
  }
});

test("review expires on cancellation and later writes cannot be silently replaced", async (t) => {
  const { base, post, add, capture, review, catalog } = await fixture(t);
  assert.equal((await fetch(base + "backup", { method: "POST" })).status, 403);
  assert.equal(
    (
      await fetch(base + "backup", {
        method: "POST",
        headers: { "X-PixlBox": "1", Origin: "https://example.org" },
      })
    ).status,
    403,
  );
  await add("First");
  const bytes = await capture();
  const path = "backup/" + (await review(bytes)).id;
  assert.equal((await post(path, undefined, "discard")).status, 200);
  assert.equal((await post(path, undefined, "replace")).status, 409);
  const next = "backup/" + (await review(bytes)).id;
  await add("Second");
  assert.equal((await post(next, undefined, "replace")).status, 409);
  assert.equal((await catalog()).length, 2);
});

test("legacy files restore, malformed data and executable schema objects are rejected", async (t) => {
  const { directory, post, review, catalog } = await fixture(t);
  const path = join(directory, "old.sqlite");
  const legacy = new DatabaseSync(path);
  legacy.exec(
    "CREATE TABLE prints(id TEXT PRIMARY KEY,title TEXT,taken TEXT,notes TEXT,original BLOB,scan BLOB,thumb BLOB,back BLOB,version INTEGER DEFAULT 1) STRICT",
  );
  legacy
    .prepare(
      "INSERT INTO prints(id,title,taken,notes,original,scan,thumb) VALUES(?,?,?,?,?,?,?)",
    )
    .run(crypto.randomUUID(), "Legacy", "1940", "", photo, photo, photo);
  legacy.close();
  const { id } = await review(await readFile(path));
  assert.equal((await post("backup/" + id, undefined, "replace")).status, 200);
  for (const sql of [
    "UPDATE prints SET scan=x'00'",
    "CREATE TRIGGER unsupported AFTER INSERT ON prints BEGIN SELECT 1; END",
  ]) {
    const changed = new DatabaseSync(path);
    changed.prepare("UPDATE prints SET scan=?").run(photo);
    changed.exec(sql);
    changed.close();
    assert.equal(
      (await post("backup/review", await readFile(path))).status,
      400,
    );
  }
  assert.equal((await post("backup/review", Buffer.alloc(1024))).status, 400);
  assert.equal((await catalog())[0].title, "Legacy");
});
test("failed replacement rolls back the live archive even after a successful review", async (t) => {
  const { directory, post, add, capture, review, catalog } = await fixture(t);
  await add("First");
  const bytes = await capture();
  await add("Second");
  const { id } = await review(bytes);
  const before = await catalog();
  const files = await readdir(directory);
  const folder = files.find(
    (name) =>
      name.startsWith(".snapshot-") &&
      existsSync(join(directory, name, "review.sqlite")),
  );
  const db = new DatabaseSync(join(directory, folder, "review.sqlite"));
  db.exec("UPDATE photos SET bytes=x'00' WHERE kind='scan'");
  db.close();
  assert.equal((await post("backup/" + id, undefined, "replace")).status, 400);
  assert.deepEqual(await catalog(), before);
});

test("a full drive stops a backup or restore first and says how much room it needs", async (t) => {
  let free = Infinity;
  const { directory, post, add, capture, review, catalog } = await fixture(t, {
    freeBytes: async () => free,
  });
  await add("First");
  const bytes = await capture();
  const { id } = await review(bytes);
  // The earlier archive moves aside, so only the new file needs room.
  free = bytes.length * 0.9 + 1e7;
  const refused = await post("backup/" + id, undefined, "replace");
  assert.equal(refused.status, 507);
  assert.match((await refused.json()).error, /needs 0\.1 GB free on the drive/);
  free = bytes.length * 1.5 + 1e7;
  assert.equal((await post("backup/review", bytes)).status, 507);
  assert.equal((await post("backup")).status, 200);
  free = 1e7;
  assert.equal((await post("backup")).status, 507);
  assert.deepEqual(
    (await readdir(directory)).filter((name) => name.startsWith(".snapshot-")),
    [],
  );
  const calls = [];
  await assert.rejects(
    snapshot(directory, join(directory, "..", "elsewhere"), async (folder) => {
      calls.push(folder);
      return bytes.length * 1.5 + 1e7;
    }),
    /GB free on the drive with your archive/,
  );
  await rm(join(directory, "..", "elsewhere"), { recursive: true });
  assert.equal((await catalog()).length, 1);
});

test("a backup within the data folder is moved, and one elsewhere is a second verified file", async (t) => {
  const { directory, add } = await fixture(t);
  await add("First");
  const inside = await snapshot(directory, join(directory, "Restore points"));
  const elsewhere = await mkdtemp(join(tmpdir(), "pixlbox-copy-"));
  t.after(() => rm(elsewhere, { recursive: true, force: true }));
  const outside = await snapshot(directory, elsewhere);
  for (const file of [inside, outside]) {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      assert.equal(db.prepare("SELECT count(*) AS n FROM photos").get().n, 4);
    } finally {
      db.close();
    }
    assert.deepEqual(await readdir(join(file, "..")), ["pixlbox.sqlite"]);
  }
  assert.ok((await readFile(inside)).equals(await readFile(outside)));
  await assert.rejects(snapshot(join(elsewhere, "none"), elsewhere), /no Pixl/);
});
