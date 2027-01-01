import test from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { archive } from "../server.js";

async function fixture(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-"));
  let server;
  async function open(folder = directory) {
    server = archive({ directory: folder, ...options }).listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port;
    return (suffix = "", body, headers = {}) =>
      fetch(base + "/api/" + suffix, {
        method: body ? "POST" : "GET",
        body,
        headers: body ? { "X-PixlBox": "1", ...headers } : headers,
      });
  }
  const close = () => new Promise((resolve) => server.close(resolve));
  t.after(async () => {
    if (server.listening) await close();
    await rm(directory, { recursive: true, force: true });
  });
  return {
    request: await open(),
    restore: async () => {
      await close();
      const backup = await mkdtemp(join(directory, "restore-"));
      await copyFile(
        join(directory, "pixlbox.sqlite"),
        join(backup, "pixlbox.sqlite"),
      );
      return open(backup);
    },
    restart: async () => {
      await close();
      return open();
    },
  };
}
const bytes = await readFile("public/place.jpg");
const image = new Blob([bytes], { type: "image/jpeg" });
function form() {
  const data = new FormData();
  for (const [k, v] of Object.entries({
    id: crypto.randomUUID(),
    title: "Colorado",
    taken: "1940",
    notes: "First",
    original: image,
    scan: image,
    thumb: image,
  }))
    data.set(k, v);
  return data;
}

test("preserves original and linked back on disk, rejects duplicate writes and stale metadata", async (t) => {
  const { request, restart } = await fixture(t);
  const data = form(),
    id = data.get("id");
  assert.equal((await request("prints", data)).status, 200);
  assert.equal((await request("prints", data)).status, 409);
  for (const k of ["original", "scan", "thumb"]) data.delete(k);
  data.set("version", "1");
  data.set("notes", "Revised");
  data.set("back", image);
  assert.equal((await request("prints", data)).status, 200);
  assert.equal((await request("prints", data)).status, 409);
  const read = await restart();
  const catalog = await (await read("prints")).json();
  assert.equal(catalog.prints.length, 1);
  assert.equal(catalog.prints[0].notes, "Revised");
  assert.equal(catalog.prints[0].version, 2);
  for (const side of ["original", "back", "scan", "thumb"]) {
    const result = await read("prints/" + id + "/" + side);
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), bytes);
  }
});
test("a new edit replaces the scan and thumbnail together and never the original", async (t) => {
  const { request, restart } = await fixture(t);
  const data = form(),
    id = data.get("id");
  const edited = await readFile("public/cover.jpg");
  const small = await readFile("public/outing.jpg");
  const jpeg = (value) => new Blob([value], { type: "image/jpeg" });
  const face = {
    person: "Jean",
    descriptor: Array(128).fill(0),
    box: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
  };
  assert.equal((await request("prints", data)).status, 200);
  function update(version, photos) {
    const change = new FormData();
    for (const [k, v] of Object.entries({
      id,
      title: "Colorado",
      taken: "1940",
      notes: "",
      version,
      ...photos,
    }))
      change.set(k, v);
    return request("prints", change);
  }
  const stored = async (call, kind) =>
    Buffer.from(await (await call("prints/" + id + "/" + kind)).arrayBuffer());
  // Half a pair, a wrong type or an older version leaves everything alone.
  const png = new Blob([
    Buffer.from("89504e470d0a1a0a", "hex"),
    Buffer.alloc(20),
  ]);
  for (const photos of [
    { scan: jpeg(edited) },
    { thumb: jpeg(small) },
    { scan: png, thumb: jpeg(small) },
    { scan: jpeg(edited), thumb: png },
    { scan: "text", thumb: "text" },
  ])
    assert.equal((await update(1, photos)).status, 400);
  const pair = { scan: jpeg(edited), thumb: jpeg(small) };
  assert.equal((await update(2, pair)).status, 409);
  for (const kind of ["scan", "thumb"])
    assert.deepEqual(await stored(request, kind), bytes);
  const saved = await update(1, {
    ...pair,
    original: jpeg(edited),
    faces: JSON.stringify([face]),
  });
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).version, 2);
  assert.equal((await update(1, pair)).status, 409);
  // Details can still be saved alone, and face records can be cleared.
  assert.equal((await update(2, {})).status, 200);
  assert.equal((await (await request("people")).json()).length, 1);
  assert.equal((await update(3, { faces: "[]" })).status, 200);
  assert.equal((await (await request("people")).json()).length, 0);
  const read = await restart();
  assert.deepEqual(await stored(read, "original"), bytes);
  assert.deepEqual(await stored(read, "scan"), edited);
  assert.deepEqual(await stored(read, "thumb"), small);
  assert.equal((await read("prints/" + id + "/back")).status, 404);
});
test("Trash persists across restarts and can only empty the exact reviewed set", async (t) => {
  const { request, restart } = await fixture(t);
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const data = form();
    data.set("back", image);
    ids.push(data.get("id"));
    assert.equal((await request("prints", data)).status, 200);
  }
  const move = (call, i, op, version) =>
    call("prints/" + ids[i] + "/" + op, String(version));
  const list = async (call) => (await (await call("prints")).json()).prints;
  const reviewed = (rows) =>
    JSON.stringify(
      rows.filter((p) => p.removed).map(({ id, version }) => ({ id, version })),
    );
  assert.equal((await move(request, 0, "trash", 1)).status, 200);
  const read = await restart();
  const first = await list(read);
  assert.equal(first.find((p) => p.id === ids[0]).removed, 1);
  assert.equal((await read("prints/" + ids[0] + "/back")).status, 200);
  const empty = (body, headers) => read("trash/empty", body, headers);
  assert.equal((await empty()).status, 404);
  assert.equal((await empty("[]")).status, 400);
  assert.equal((await empty("bad")).status, 400);
  assert.equal((await empty(reviewed(first), { "X-PixlBox": "" })).status, 403);
  assert.equal((await move(read, 1, "trash", 1)).status, 200);
  assert.equal((await empty(reviewed(first))).status, 409);
  const both = reviewed(await list(read));
  assert.equal((await move(read, 0, "restore", 2)).status, 200);
  assert.equal((await empty(both)).status, 409);
  assert.equal((await move(read, 0, "trash", 3)).status, 200);
  assert.equal((await empty(both)).status, 409);
  const current = await list(read);
  assert.equal(current.length, 3);
  const result = await empty(reviewed(current));
  assert.deepEqual(await result.json(), { deleted: 2 });
  const reopened = await restart();
  assert.deepEqual(
    (await list(reopened)).map((p) => p.id),
    [ids[2]],
  );
  for (const side of ["original", "scan", "thumb", "back"]) {
    assert.equal((await reopened("prints/" + ids[0] + "/" + side)).status, 404);
    assert.deepEqual(
      Buffer.from(
        await (await reopened("prints/" + ids[2] + "/" + side)).arrayBuffer(),
      ),
      bytes,
    );
  }
});
test("rejects malformed saves, external origins and writes without a local client header", async (t) => {
  const { request } = await fixture(t);
  const data = form();
  data.set("back", new Blob(["invalid"]));
  assert.equal((await request("prints", data)).status, 400);
  assert.equal(
    (await request("prints", data, { "X-PixlBox": "" })).status,
    403,
  );
  assert.equal(
    (await request("prints", null, { origin: "https://example.com" })).status,
    403,
  );
  const { version } = JSON.parse(await readFile("package.json"));
  assert.deepEqual(await (await request("prints")).json(), {
    app: { version },
    prints: [],
    ai: false,
  });
  assert.equal((await request("transcribe", image)).status, 403);
});
test("only explicit transcription calls a fixed endpoint and strips provider errors", async (t) => {
  let calls = 0;
  const { request } = await fixture(t, {
    key: "mock-secret",
    send: async (url, opts) => {
      calls++;
      assert.equal(url, "https://api.openai.com/v1/responses");
      assert.equal(JSON.parse(opts.body).store, false);
      assert.equal(opts.headers.Authorization, "Bearer mock-secret");
      if (calls === 2) return new Response("mock-secret", { status: 401 });
      return Response.json({
        status: "completed",
        output: [{ content: [{ type: "output_text", text: "Colorado" }] }],
      });
    },
  });
  const data = form();
  data.set("back", image);
  assert.equal((await request("prints", data)).status, 200);
  assert.equal(calls, 0);
  assert.deepEqual(await (await request("transcribe", image)).json(), {
    text: "Colorado",
  });
  const failure = await request("transcribe", image);
  assert.equal(failure.status, 502);
  assert.doesNotMatch(await failure.text(), /mock-secret/);
});

test("a stopped archive can be restored from just the database in a new folder", async (t) => {
  const { request, restore } = await fixture(t);
  const data = form();
  const back = await readFile("public/cover.jpg");
  data.set("back", new Blob([back]));
  assert.equal((await request("prints", data)).status, 200);
  const read = await restore();
  const { prints } = await (await read("prints")).json();
  assert.equal(prints[0].notes, "First");
  for (const [side, expected] of [
    ["original", bytes],
    ["back", back],
  ]) {
    const photo = await read("prints/" + data.get("id") + "/" + side);
    assert.deepEqual(Buffer.from(await photo.arrayBuffer()), expected);
  }
});

test("a wrong back can be replaced, but only from the version on screen", async (t) => {
  const { request } = await fixture(t);
  const data = form();
  const id = data.get("id");
  const right = await readFile("public/cover.jpg");
  data.set("back", image);
  assert.equal((await request("prints", data)).status, 200);
  for (const k of ["original", "scan", "thumb"]) data.delete(k);
  data.set("back", new Blob([right]));
  data.set("version", "9");
  assert.equal((await request("prints", data)).status, 409);
  const read = async (side) =>
    Buffer.from(
      await (await request("prints/" + id + "/" + side)).arrayBuffer(),
    );
  assert.deepEqual(await read("back"), bytes);
  data.set("version", "1");
  const saved = await (await request("prints", data)).json();
  assert.equal(saved.version, 2);
  assert.equal(saved.hasBack, 1);
  assert.deepEqual(await read("back"), right);
  assert.deepEqual(await read("original"), bytes);
});

test("a folder import finds the same original however it was saved before", async (t) => {
  const { request } = await fixture(t);
  const send = async (bulk, original = image, back) => {
    const data = form();
    data.set("original", original);
    if (bulk) data.set("bulk", "1");
    if (back) data.set("back", back);
    const response = await request("prints", data);
    return { status: response.status, ...(await response.json()) };
  };
  const first = await send(false);
  // Edit a copy and deliberate second saves share an original.
  const second = await send(false);
  assert.equal(second.status, 200);
  const again = await send(true);
  assert.equal(again.duplicate, true);
  const trash = async ({ id }) =>
    assert.equal((await request(`prints/${id}/trash`, "1")).status, 200);
  await trash(first);
  assert.equal((await send(true)).id, second.id);
  assert.equal((await send(true, image, image)).status, 409);
  await trash(second);
  assert.match((await send(true)).error, /Already in Trash/);
  const other = new Blob([await readFile("public/outing.jpg")]);
  const fresh = await send(true, other, image);
  assert.equal(fresh.duplicate, undefined);
  assert.equal((await send(true, other, image)).id, fresh.id);
  assert.equal((await send(true, other)).id, fresh.id);
  assert.equal((await send(false, other)).status, 200);
});
