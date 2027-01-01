import test from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archive } from "../server.js";

const access = "a".repeat(20) + "B-_9".repeat(6);
async function folder(t, close = () => {}) {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-access-"));
  // Windows refuses to remove an archive that is still open.
  t.after(async () => {
    await close();
    await rm(directory, { recursive: true, force: true, maxRetries: 4 });
  });
  return directory;
}
// fetch() sets its own Sec-Fetch headers, so send these by hand.
function get(port, path, headers = {}, method = "GET", body) {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: "127.0.0.1", port, path, method, headers },
      async (res) => {
        const chunks = [];
        for await (const chunk of res) chunks.push(chunk);
        resolve({
          status: res.statusCode,
          headers: res.headers,
          text: Buffer.concat(chunks).toString(),
        });
      },
    );
    req.on("error", reject).end(body);
  });
}
async function open(t, options) {
  let server;
  const directory = await folder(
    t,
    () => new Promise((resolve) => server.close(resolve)),
  );
  server = archive({ directory, ...options }).listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

test("a locked archive answers only the browser that used the private link", async (t) => {
  const port = await open(t, { access });
  const page = await get(port, "/");
  assert.equal(page.status, 401);
  assert.match(page.headers["content-type"], /^text\/html/);
  assert.match(page.text, /tray icon or Start menu.*Node or Docker/);
  assert.doesNotMatch(page.text, /<script|assets/);
  for (const path of ["/api/prints", "/api/people", "/api/phone/networks"]) {
    const reply = await get(port, path);
    assert.equal(reply.status, 401);
    assert.match(JSON.parse(reply.text).error, /Open PixlBox again/);
  }
  const save = { "X-PixlBox": "1" };
  assert.equal((await get(port, "/api/backup", save, "POST")).status, 401);
  assert.equal(
    (await get(port, "/open?key=" + access, save, "POST")).status,
    401,
  );
  for (const key of ["", "?key=", "?key=" + access.slice(1), "?key=wrong"]) {
    const reply = await get(port, "/open" + key);
    assert.equal(reply.status, 401);
    assert.equal(reply.headers["set-cookie"], undefined);
  }
  const opened = await get(port, "/open?key=" + access);
  assert.equal(opened.status, 303);
  assert.equal(opened.headers.location, "/");
  assert.equal(opened.headers["cache-control"], "no-store");
  assert.equal(opened.headers["referrer-policy"], "no-referrer");
  const [cookie] = opened.headers["set-cookie"];
  assert.equal(
    cookie,
    `pixlbox-${port}-access=${access}; HttpOnly; SameSite=Strict; Path=/`,
  );
  const pair = cookie.split(";")[0];
  // Another local site can plant a cookie with the same name.
  for (const Cookie of [pair, `theme=x; pixlbox-${port}-access=bad; ${pair}`])
    assert.equal((await get(port, "/api/prints", { Cookie })).status, 200);
  for (const Cookie of [
    `pixlbox-${port}-access=bad`,
    `pixlbox-${port + 1}-access=${access}`,
    `x${pair}`,
  ])
    assert.equal((await get(port, "/api/prints", { Cookie })).status, 401);
  // The cookie never replaces the website check.
  const foreign = { Cookie: pair, "Sec-Fetch-Site": "cross-site" };
  assert.equal((await get(port, "/api/prints", foreign)).status, 403);
});

test("the lock stays off without a key, and a weak key is refused", async (t) => {
  const port = await open(t);
  assert.equal((await get(port, "/api/prints")).status, 200);
  assert.equal((await get(port, "/open?key=" + access)).status, 404);
  const directory = await folder(t);
  for (const weak of ["short", "a".repeat(40) + "; Path=/x"])
    assert.throws(() => archive({ directory, access: weak }), /access key/);
});

test("a link on a website gets a page in plain words, other requests stay refused", async (t) => {
  const port = await open(t);
  const link = {
    "Sec-Fetch-Site": "cross-site",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Dest": "document",
  };
  const page = await get(port, "/", link);
  assert.equal(page.status, 403);
  assert.match(page.headers["content-type"], /^text\/html/);
  assert.match(page.headers["content-security-policy"], /^default-src 'none'/);
  assert.match(page.headers["content-security-policy"], /frame-ancestors/);
  assert.match(page.text, /Start menu or its tray icon\. With Node or Docker/);
  assert.ok(page.text.includes(`type http://127.0.0.1:${port} into`));
  assert.doesNotMatch(page.text, /<script|href|assets/);
  const rebound = await get(port, "/", { ...link, Host: "evil.example<b>" });
  assert.equal(rebound.status, 403);
  assert.doesNotMatch(rebound.text, /evil/);
  for (const headers of [
    { ...link, "Sec-Fetch-Dest": "iframe" },
    { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "no-cors" },
    { Host: "evil.example" },
  ]) {
    const reply = await get(port, "/api/prints", headers);
    assert.equal(reply.status, 403);
    assert.deepEqual(JSON.parse(reply.text), {
      error: "Open PixlBox locally.",
    });
  }
});

const run = (args, env) =>
  new Promise((resolve) =>
    execFile(
      process.execPath,
      args,
      { env: { ...process.env, ...env }, timeout: 20_000 },
      (error, stdout, stderr) =>
        resolve({ code: error?.code ?? 0, stdout, stderr }),
    ),
  );
// Packaged builds place desktop.js beside server.js. This resolves the same way.
const app = [
  "--input-type=module",
  "--eval",
  await readFile("packaging/windows/desktop.js", "utf8"),
];

test("a busy port or an unusable data folder gives one sentence and exit code 1", async (t) => {
  const directory = await folder(t);
  const taken = createServer().listen(0, "127.0.0.1");
  await once(taken, "listening");
  t.after(() => taken.close());
  const busy = String(taken.address().port);
  const blocked = join(directory, "file");
  await writeFile(blocked, "");
  for (const [folder, port, sentence] of [
    [
      directory,
      busy,
      `port ${busy} is already in use by another program or another copy`,
    ],
    [join(blocked, "data"), "0", "cannot write to its data folder"],
  ]) {
    const plain = await run(["server.js"], {
      PORT: port,
      PIXLBOX_DATA: folder,
    });
    const windows = await run(app, {
      PIXLBOX_DESKTOP_PORT: port,
      PIXLBOX_DESKTOP_DATA: folder,
      PIXLBOX_DESKTOP_ACCESS: access,
    });
    assert.deepEqual([plain.code, windows.code], [1, 1]);
    assert.equal(plain.stdout + windows.stderr, "");
    for (const text of [plain.stderr, windows.stdout]) {
      assert.match(text, /^PixlBox could not start because .+\.\n$/);
      assert.ok(text.includes(sentence), text);
    }
  }
  // The port comes first, so a second copy never touches the archive.
  assert.deepEqual(await readdir(directory), ["file"]);
});

test("the Windows app never starts unlocked, and stops when its launcher goes", async (t) => {
  const directory = await folder(t);
  const spare = createServer().listen(0, "127.0.0.1");
  await once(spare, "listening");
  const port = String(spare.address().port);
  await new Promise((resolve) => spare.close(resolve));
  const env = { PIXLBOX_DESKTOP_PORT: port, PIXLBOX_DESKTOP_DATA: directory };
  const unlocked = await run(app, env);
  assert.equal(unlocked.code, 1);
  assert.match(unlocked.stdout, /access key/);
  const child = spawn(process.execPath, app, {
    env: { ...process.env, ...env, PIXLBOX_DESKTOP_ACCESS: access },
    stdio: ["pipe", "pipe", "inherit"],
  });
  t.after(() => child.kill());
  let lines = "";
  child.stdout.on("data", (text) => (lines += text));
  while (!/idle/.test(lines)) await once(child.stdout, "data");
  assert.deepEqual(lines.trim().split("\n").sort(), ["busy", "idle", "ready"]);
  assert.equal((await get(port, "/api/prints")).status, 401);
  child.stdin.end();
  const [code] = await once(child, "exit");
  assert.equal(code, 0);
});
