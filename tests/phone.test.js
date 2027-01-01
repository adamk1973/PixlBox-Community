import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { networkChoices, phoneService } from "../phone-service.js";

test("suggest the home route ahead of host-only Ethernet and virtual adapters", () => {
  const adapters = {
    "Ethernet 4": [{ address: "192.168.56.1" }],
    "vEthernet (WSL)": [{ address: "172.25.80.1" }],
    "Ethernet 3": [{ address: "192.168.1.3" }],
    "Wi-Fi 2": [{ address: "10.0.0.2" }],
    Internal: [{ address: "10.0.0.9", internal: true }],
    Other: [{ address: "203.0.113.1" }, { address: "192.168.1.3" }],
  };
  const wired = "  0.0.0.0   0.0.0.0   192.168.1.1   192.168.1.3   25\r\n";
  const wifi = "0.0.0.0 0.0.0.0 10.0.0.1 10.0.0.2 10";
  const choices = networkChoices(adapters, wired);
  assert.equal(choices.length, 4);
  assert.equal(choices[0].name, "Ethernet 3");
  assert.equal(choices.at(-1).name, "vEthernet (WSL)");
  assert.equal(networkChoices(adapters, wired + wifi)[0].name, "Wi-Fi 2");
  assert.equal(networkChoices(adapters)[0].name, "Wi-Fi 2");
});

// Run only on loopback. Both clocks are under test control.
async function harness(t, container = false) {
  let time = 0;
  const service = phoneService({
    networks: () => [{ name: "test", address: "127.0.0.1" }],
    container,
    now: () => time,
    body: async (req, limit) => {
      const bytes = Buffer.from(await new Response(req).arrayBuffer());
      assert.ok(bytes.length <= limit);
      return bytes;
    },
    check: (valid, message, status = 400) => {
      if (!valid) throw Object.assign(new Error(message), { status });
    },
    imageType: (bytes) => {
      assert.equal(bytes[0], 255);
      return "image/jpeg";
    },
  });
  const desktop = createServer(async (req, res) => {
    try {
      await service.handle({
        req,
        res,
        path: req.url,
        json: (v) => res.end(JSON.stringify(v)),
      });
    } catch (error) {
      res.writeHead(error.status || 500).end();
    }
  }).listen(0, "127.0.0.1");
  await once(desktop, "listening");
  t.after(() => {
    service.close();
    desktop.close();
    desktop.closeAllConnections();
  });
  const pc = (op, body) =>
    fetch("http://127.0.0.1:" + desktop.address().port + "/api/phone/" + op, {
      method: body ? "POST" : "GET",
      body,
    });
  return {
    pc,
    tick: (ms) => {
      time += ms;
    },
  };
}

test("phone connections are off until explicitly started on a listed interface", async (t) => {
  const { pc } = await harness(t);
  assert.equal((await pc("start", "0.0.0.0")).status, 400);
  assert.equal((await pc("state", "unknown")).status, 410);
  const docker = await harness(t, true);
  assert.deepEqual((await (await docker.pc("networks")).json()).networks, []);
  assert.equal((await docker.pc("start", "127.0.0.1")).status, 400);
});

test("only a paired phone can deliver an authenticated pair, once, while the desktop stays open", async (t) => {
  const { pc, tick } = await harness(t);
  const { owner, url } = await (await pc("start", "127.0.0.1")).json();
  assert.equal((await pc("start", "127.0.0.1")).status, 409);
  const { origin, hash } = new URL(url);
  const [token, key] = hash.slice(1).split(".");
  const device = randomBytes(16).toString("hex");
  const id = randomBytes(12);
  const headers = {
    origin,
    "x-pair": token,
    "x-device": device,
    "x-transfer": id.toString("hex"),
  };
  const post = (path, extra = {}, body) =>
    fetch(origin + "/" + path, {
      method: "POST",
      headers: { ...headers, ...extra },
      body,
    });
  assert.equal((await post("join", { "x-pair": "wrong" })).status, 403);
  assert.equal(
    (await post("join", { origin: "http://example.invalid" })).status,
    403,
  );
  assert.equal((await post("join")).status, 200);
  assert.equal(
    (await post("join", { "x-device": "a".repeat(32) })).status,
    403,
  );
  assert.equal((await pc("state", token)).status, 410);
  assert.equal((await post("send", {}, randomBytes(60))).status, 400);
  const payload = Buffer.from([0, 0, 0, 3, 255, 216, 255, 255, 216, 255]);
  const sealed = chacha20poly1305(Buffer.from(key, "hex"), id).encrypt(payload);
  assert.equal((await post("send", {}, sealed)).status, 200);
  const { pending } = await (await pc("state", owner)).json();
  assert.equal(pending, id.toString("hex"));
  assert.deepEqual(
    Buffer.from(await (await pc("receive/" + pending, owner)).arrayBuffer()),
    payload,
  );
  // A second print joins the line instead of waiting for the first review.
  const second = randomBytes(12);
  const next = chacha20poly1305(Buffer.from(key, "hex"), second).encrypt(
    payload,
  );
  const queued = { "x-transfer": second.toString("hex") };
  assert.equal((await post("send", queued, sealed)).status, 400);
  assert.deepEqual(await (await post("send", queued, next)).json(), {
    state: "waiting",
    waiting: 2,
    saved: 0,
  });
  assert.equal((await (await pc("state", owner)).json()).pending, pending);
  assert.equal((await pc("skip/" + pending, owner)).status, 200);
  assert.equal(
    (await (await post("send", {}, sealed)).json()).state,
    "skipped",
  );
  const line = await (await pc("state", owner)).json();
  assert.equal(line.pending, second.toString("hex"));
  assert.equal(line.waiting, 1);
  const { states } = await (
    await post("status", {}, [id.toString("hex"), line.pending].join(","))
  ).json();
  assert.deepEqual(Object.values(states), ["skipped", "waiting"]);
  assert.equal((await pc("skip/" + line.pending, owner)).status, 200);
  assert.equal((await pc("skip/" + line.pending, owner)).status, 404);
  assert.equal((await (await pc("state", owner)).json()).pending, undefined);
  tick(121000);
  assert.equal((await pc("state", owner)).status, 410);
  await assert.rejects(fetch(origin));
});

test("an unused pairing code expires even when the PC keeps checking", async (t) => {
  const { pc, tick } = await harness(t);
  const { owner } = await (await pc("start", "127.0.0.1")).json();
  for (let n = 0; n < 9; n++) {
    tick(60000);
    assert.equal((await pc("state", owner)).status, 200);
  }
  tick(60000);
  assert.equal((await pc("state", owner)).status, 410);
});

async function paired(pc) {
  const { owner, url } = await (await pc("start", "127.0.0.1")).json();
  const { origin, hash } = new URL(url);
  const [token, key] = hash.slice(1).split(".");
  const device = randomBytes(16).toString("hex");
  const post = (path, id = "", body) =>
    fetch(origin + "/" + path, {
      method: "POST",
      headers: {
        origin,
        "x-pair": token,
        "x-device": device,
        "x-transfer": id,
      },
      body,
    });
  const send = (id = randomBytes(12)) =>
    post(
      "send",
      id.toString("hex"),
      chacha20poly1305(Buffer.from(key, "hex"), id).encrypt(
        Buffer.from([0, 0, 0, 3, 255, 216, 255]),
      ),
    );
  assert.equal((await post("join")).status, 200);
  return { owner, send, post };
}

test("the stack is bounded and each review makes room for one more", async (t) => {
  const { pc } = await harness(t);
  const { owner, send } = await paired(pc);
  for (let n = 0; n < 25; n++) assert.equal((await send()).status, 200);
  const extra = randomBytes(12);
  const full = await send(extra);
  assert.equal(full.status, 409);
  assert.match((await full.json()).error, /25 prints waiting/);
  const { pending } = await (await pc("state", owner)).json();
  assert.equal((await pc("skip/" + pending, owner)).status, 200);
  assert.equal((await send(extra)).status, 200);
});

test("sending and reviewing keep a session open, and an hour of quiet ends it", async (t) => {
  const { pc, tick } = await harness(t);
  const { owner, send } = await paired(pc);
  const wait = async (minutes) => {
    let status;
    for (let n = 0; n < minutes; n++) {
      tick(60000);
      status = (await pc("state", owner)).status;
    }
    return status;
  };
  for (let n = 0; n < 2; n++) {
    assert.equal(await wait(45), 200);
    assert.equal((await send()).status, 200);
  }
  assert.equal(await wait(45), 200);
  const { pending } = await (await pc("state", owner)).json();
  assert.equal((await pc("skip/" + pending, owner)).status, 200);
  assert.equal(await wait(59), 200);
  assert.equal(await wait(1), 410);
});
