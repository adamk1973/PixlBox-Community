import test from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { archive } from "../server.js";
import { lockArchive, openStorage, printWriter } from "../storage.js";

const photo = readFileSync("public/place.jpg");
const row = (original = photo) => ({
  id: crypto.randomUUID(),
  title: "A weekend away",
  taken: "1940",
  notes: "",
  original,
  scan: photo,
  thumb: photo,
});
// Node runs these in the order they were added, but Windows cannot remove a
// folder while a server still has files open in it. Undo the last step first.
const steps = new WeakMap();
function afterwards(t, work) {
  if (!steps.has(t)) {
    steps.set(t, []);
    t.after(async () => {
      for (const step of steps.get(t).reverse()) await step();
    });
  }
  steps.get(t).push(work);
}
function folder(t) {
  const directory = mkdtempSync(join(tmpdir(), "pixlbox-startup-"));
  afterwards(t, () =>
    rmSync(directory, { recursive: true, force: true, maxRetries: 8 }),
  );
  return directory;
}
function fill(directory, rows) {
  const { db } = openStorage(directory);
  const save = printWriter(db);
  for (const item of rows) save(item);
  db.close();
}
async function serve(t, directory) {
  const server = archive({ directory }).listen(0, "127.0.0.1");
  await once(server, "listening");
  afterwards(
    t,
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const post = (path, body, action = "") =>
    fetch(base + path, {
      method: "POST",
      headers: { "X-PixlBox": "1", "X-Backup-Action": action },
      body,
    });
  const catalog = async () => (await fetch(base + "prints")).json();
  const add = (fields = row()) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields))
      data.set(key, Buffer.isBuffer(value) ? new Blob([value]) : value);
    return post("prints", data);
  };
  return { server, post, catalog, add };
}
async function port() {
  const spare = createServer().listen(0, "127.0.0.1");
  await once(spare, "listening");
  const number = String(spare.address().port);
  await new Promise((resolve) => spare.close(resolve));
  return number;
}

test("one archive opens in one process, and a killed one leaves nothing in the way", async (t) => {
  const directory = folder(t);
  const env = { ...process.env, PIXLBOX_DATA: directory };
  const first = spawn(process.execPath, ["server.js"], {
    env: { ...env, PORT: await port() },
    stdio: ["ignore", "pipe", "inherit"],
  });
  afterwards(t, () => first.kill("SIGKILL"));
  await once(first.stdout, "data");
  const other = { env: { ...env, PORT: await port() }, timeout: 20_000 };
  const { code, text } = await new Promise((resolve) =>
    execFile(process.execPath, ["server.js"], other, (error, out, text) =>
      resolve({ code: error?.code, text: out + text }),
    ),
  );
  assert.equal(code, 1);
  assert.match(text, /^PixlBox could not start because another copy .+\.\n$/);
  first.kill("SIGKILL");
  await once(first, "exit");
  assert.ok(existsSync(join(directory, "pixlbox.lock")));
  lockArchive(directory).close();
});

test("the page answers while a cut-off change is still being undone", async (t) => {
  const directory = folder(t);
  const big = Buffer.concat([photo, Buffer.alloc(8e6, 1)]);
  const rows = Array.from({ length: 12 }, () => row(big));
  fill(directory, rows);
  const live = join(directory, "pixlbox.sqlite");
  const before = readFileSync(live);
  // An earlier version that stopped halfway leaves a journal like this one.
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `import { DatabaseSync } from "node:sqlite";
      const db = new DatabaseSync(process.argv[1]);
      db.exec("PRAGMA secure_delete=ON; PRAGMA cache_size=10; BEGIN; DELETE FROM photos; DELETE FROM prints");
      console.log("halfway");
      setInterval(() => {}, 1000);`,
      live,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  await once(child.stdout, "data");
  child.kill("SIGKILL");
  await once(child, "exit");
  assert.ok(statSync(live + "-journal").size > 5e7);
  const { server, catalog } = await serve(t, directory);
  const seen = [];
  server.on("working", (on) => seen.push(on));
  // This request is answered from the event loop that used to be blocked.
  const url = "http://127.0.0.1:" + server.address().port + "/nothing";
  assert.equal((await fetch(url)).status, 404);
  assert.deepEqual(seen, []);
  let prints;
  while (!(prints = (await catalog()).prints));
  assert.equal(prints.length, 12);
  assert.deepEqual(seen, [false]);
  assert.ok(readFileSync(live).equals(before));
});

test("a restore never changes the live file, and keeps it whole as the restore point", async (t) => {
  const directory = folder(t);
  fill(directory, [row(), row()]);
  const live = join(directory, "pixlbox.sqlite");
  const before = readFileSync(live);
  const copy = join(directory, "backup");
  copyFileSync(live, copy);
  const { server, post, catalog, add } = await serve(t, directory);
  const { id } = await (await post("backup/review", readFileSync(copy))).json();
  const order = [];
  server.on("working", (on) => order.push(on));
  const { recovery } = await (
    await post("backup/" + id, undefined, "replace")
  ).json();
  assert.deepEqual(order, [true, false]);
  assert.match(recovery, /^Restore points\/Before restore /);
  assert.ok(readFileSync(join(directory, recovery)).equals(before));
  assert.equal((await catalog()).prints.length, 2);
  // The connection belongs to the new file now.
  assert.equal((await add()).status, 200);
  assert.equal((await catalog()).prints.length, 3);
  assert.ok(readFileSync(join(directory, recovery)).equals(before));
  assert.ok(!existsSync(join(directory, "pixlbox.upgrade.sqlite")));
});

test("a restore stopped at any rename opens as the earlier or the restored archive", (t) => {
  const count = ({ db }) => {
    const { n } = db.prepare("SELECT count(*) AS n FROM prints").get();
    db.close();
    return n;
  };
  const made = (rows) => {
    const directory = folder(t);
    fill(directory, rows);
    return join(directory, "pixlbox.sqlite");
  };
  const earlier = made([row()]);
  const restored = made([row(), row()]);
  for (const [name, gone, expected] of [
    ["pixlbox.upgrade.sqlite", false, 1],
    ["pixlbox.upgraded.sqlite", false, 1],
    ["pixlbox.upgraded.sqlite", true, 2],
  ]) {
    const directory = folder(t);
    copyFileSync(restored, join(directory, name));
    const live = join(directory, "pixlbox.sqlite");
    copyFileSync(earlier, live);
    const point = join(directory, "Restore points");
    mkdirSync(point);
    if (gone) renameSync(live, join(point, "pixlbox.sqlite"));
    assert.equal(count(openStorage(directory)), expected);
    assert.ok(!existsSync(join(directory, name)));
  }
});

test("saves and backups work at the same time", async (t) => {
  const directory = folder(t);
  const big = Buffer.concat([photo, Buffer.alloc(8e6, 1)]);
  fill(
    directory,
    Array.from({ length: 20 }, () => row(big)),
  );
  const { post, add, catalog } = await serve(t, directory);
  await catalog();
  let saving = true;
  const statuses = new Set();
  const saver = (async () => {
    while (saving) statuses.add((await add()).status);
  })();
  for (let n = 0; n < 3; n++) assert.equal((await post("backup")).status, 200);
  saving = false;
  await saver;
  assert.deepEqual([...statuses], [200]);
});

test("a database held by another program is called busy, not full", async (t) => {
  const directory = folder(t);
  const { catalog, add } = await serve(t, directory);
  await catalog();
  // Let the first clean-up of free space finish.
  await new Promise((resolve) => setTimeout(resolve, 200));
  const other = new DatabaseSync(join(directory, "pixlbox.sqlite"));
  other.exec("BEGIN EXCLUSIVE");
  const reply = await add();
  other.exec("ROLLBACK");
  other.close();
  assert.equal(reply.status, 503);
  assert.match((await reply.json()).error, /^Another program.+Nothing was/);
  assert.equal((await add()).status, 200);
});

test("restore points on another drive are explained before anything changes", async (t) => {
  // Linux machines usually have a second file system in memory.
  const shared = "/dev/shm";
  if (!existsSync(shared) || statSync(shared).dev === statSync(tmpdir()).dev)
    return t.skip("needs a second drive");
  const directory = folder(t);
  const elsewhere = mkdtempSync(join(shared, "pixlbox-"));
  afterwards(t, () => rmSync(elsewhere, { recursive: true, force: true }));
  fill(directory, [row()]);
  symlinkSync(elsewhere, join(directory, "Restore points"));
  const { post, catalog } = await serve(t, directory);
  const bytes = readFileSync(join(directory, "pixlbox.sqlite"));
  const { id } = await (await post("backup/review", bytes)).json();
  const refused = await post("backup/" + id, undefined, "replace");
  assert.equal(refused.status, 503);
  assert.match((await refused.json()).error, /is on another drive/);
  assert.equal((await catalog()).prints.length, 1);
  assert.deepEqual(readdirSync(elsewhere), []);
  assert.deepEqual(
    readdirSync(directory).filter((name) => /upgrade|snapshot/.test(name)),
    [],
  );
});

test("a release refuses drafts and other images, and accepts the tested one again", async (t) => {
  if (process.platform === "win32") return t.skip("runs on Linux");
  const bin = folder(t);
  const stub = (name, text) =>
    writeFileSync(join(bin, name), "#!/bin/bash\n" + text, { mode: 0o755 });
  stub(
    "curl",
    `[[ "$*" == *token?service* ]] && { echo '{"token":"x"}'; exit; }
    [[ "$*" == *ghcr.io* ]] || { echo -n 404; exit; }
    while [ $# -gt 0 ]; do [ "$1" = -D ] && printf 'Docker-Content-Digest: sha256:aa\\r\\n' > "$2"; shift; done
    echo -n 200`,
  );
  stub("gh", 'echo "$DRAFT"');
  const check = (kinds, env) =>
    new Promise((resolve) =>
      execFile(
        "packaging/release/unused.sh",
        kinds,
        {
          env: {
            ...process.env,
            PATH: bin + ":" + process.env.PATH,
            GH_TOKEN: "x",
            GITHUB_REPOSITORY: "a/b",
            ...env,
          },
        },
        (error, text) => resolve([error?.code ?? 0, text]),
      ),
    );
  assert.equal((await check(["tag", "release", "draft"], { DRAFT: "" }))[0], 0);
  const draft = await check(["draft"], { DRAFT: "https://example.com/draft" });
  assert.equal(draft[0], 1);
  assert.match(draft[1], /draft .+ already exists/);
  for (const [TESTED, code] of [
    ["", 1],
    ["sha256:bb", 1],
    ["sha256:aa", 0],
  ])
    assert.equal((await check(["image"], { TESTED }))[0], code);
});
