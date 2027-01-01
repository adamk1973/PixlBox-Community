import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { randomBytes, createDecipheriv } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { isIPv4 } from "node:net";

const MAX_SIDE = 32 * 1024 * 1024;
const minute = 60_000;
// Prints wait in memory for review on the PC, so keep the stack bounded.
const MAX_WAITING = 25;
const MAX_WAITING_BYTES = 400 * 1024 * 1024;
const privateIP = (ip) =>
  isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
// Windows can call a host-only VirtualBox adapter "Ethernet 4". Read the
// local route table to identify the router without probing other machines.
function windowsRoutes() {
  if (process.platform !== "win32" || !process.env.SystemRoot) return "";
  return new Promise((resolve) => {
    execFile(
      join(process.env.SystemRoot, "System32", "route.exe"),
      ["PRINT", "-4", "0.0.0.0"],
      { windowsHide: true, timeout: 2000 },
      (error, stdout) => resolve(error ? "" : stdout),
    );
  });
}

export function networkChoices(adapters, routes = "") {
  const metrics = new Map();
  for (const row of routes.split(/\r?\n/)) {
    const [dest, mask, gateway, address, cost] = row.trim().split(/\s+/);
    if (
      dest !== "0.0.0.0" ||
      mask !== dest ||
      !isIPv4(gateway) ||
      !isIPv4(address)
    )
      continue;
    if (Number.isFinite(Number(cost)))
      metrics.set(
        address,
        Math.min(metrics.get(address) ?? Infinity, Number(cost)),
      );
  }
  const choices = new Map();
  for (const [name, items] of Object.entries(adapters)) {
    const virtual =
      /virtual|vpn|docker|wsl|^vethernet|vmware|vbox|tailscale|wireguard|^(tun|tap|wg|br-)\d*/i.test(
        name,
      );
    const wifi = /wi[- ]?fi|wireless|^wl/i.test(name);
    for (const { internal, address } of items) {
      if (internal || !privateIP(address) || choices.has(address)) continue;
      choices.set(address, { name, address, virtual, wifi });
    }
  }
  return [...choices.values()]
    .sort(
      (a, b) =>
        Number(a.virtual) - Number(b.virtual) ||
        (metrics.get(a.address) ?? Infinity) -
          (metrics.get(b.address) ?? Infinity) ||
        Number(b.wifi) - Number(a.wifi),
    )
    .map(({ name, address }) => ({ name, address }));
}
function interfaces(routes) {
  return networkChoices(networkInterfaces(), routes);
}

// A separate, short-lived receiver. It never has a reference to the archive.
export function phoneService({
  container,
  body,
  imageType,
  check,
  networks = interfaces,
  now = Date.now,
}) {
  let live;
  function close(session = live) {
    if (!session || session !== live) return;
    live = null;
    clearInterval(session.timer);
    session.queue.length = 0;
    session.key.fill(0);
    session.server.close();
    session.server.closeAllConnections();
  }
  function expire() {
    if (
      live &&
      (now() >= live.expires || now() - live.lastDesktop > 2 * minute)
    )
      close();
  }
  // Sending, saving and removing prints all keep a paired session open.
  const extend = (session) => {
    session.expires = now() + 60 * minute;
  };
  function finish(id, result) {
    const index = live?.queue.findIndex((print) => print.id === id) ?? -1;
    if (index < 0) return;
    live.results.set(id, result);
    live.queue.splice(index, 1);
    extend(live);
  }
  async function receive(s, req, res) {
    const reply = (status, value) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(value));
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
    );
    try {
      expire();
      const path = req.url;
      if (
        live !== s ||
        req.headers.host !== s.host ||
        !(
          privateIP(req.socket.remoteAddress) ||
          req.socket.remoteAddress === "127.0.0.1"
        )
      )
        return reply(403, {
          error: "Use the current QR code on your home network.",
        });
      if (req.method === "GET") {
        const asset = path === "/" ? "/index.html" : path;
        if (
          path !== "/" &&
          !/^\/assets\/[\w-]+\.(css|js|woff2?|webp)$/.test(path)
        )
          return reply(404, { error: "Not found." });
        const file = await readFile(
          new URL("./dist/phone" + asset, import.meta.url),
        );
        res.setHeader(
          "Content-Type",
          {
            ".html": "text/html; charset=utf-8",
            ".js": "text/javascript",
            ".css": "text/css",
            ".woff2": "font/woff2",
            ".woff": "font/woff",
            ".webp": "image/webp",
          }[extname(asset)],
        );
        return res.end(file);
      }
      const client = req.headers["x-device"];
      if (
        req.method !== "POST" ||
        req.headers.origin !== "http://" + s.host ||
        req.headers["x-pair"] !== s.token ||
        !/^[a-f0-9]{32}$/.test(client) ||
        (s.device && s.device !== client)
      )
        return reply(403, {
          error: "Start a new session on your computer and scan its code.",
        });
      if (path === "/join" && !s.device) {
        s.device = client;
        extend(s);
      }
      if (!s.device) return reply(403, { error: "Scan the QR code first." });
      const id = req.headers["x-transfer"];
      const progress = () => ({
        state: s.results.get(id) || "ready",
        waiting: s.queue.length,
        saved: [...s.results.values()].filter((x) => x === "saved").length,
      });
      if (path === "/join" || path === "/status") {
        // The phone asks about the prints it still holds.
        const ids = (await body(req, 4096)).toString().split(",");
        const states = {};
        for (const key of ids)
          if (s.results.has(key)) states[key] = s.results.get(key);
        return reply(200, { ...progress(), states });
      }
      if (path !== "/send" || !/^[a-f0-9]{24}$/.test(id))
        return reply(404, { error: "Not found." });
      if (s.results.has(id)) return reply(200, progress());
      if (s.uploading)
        return reply(409, {
          error: "Your last print is still arriving. Try again in a moment.",
        });
      if (
        s.queue.length >= MAX_WAITING ||
        s.queue.reduce((sum, print) => sum + print.bytes.length, 0) >=
          MAX_WAITING_BYTES
      )
        return reply(409, {
          error: `Your PC has ${s.queue.length} prints waiting. Review a few there, then send this one.`,
        });
      if (s.results.size >= 500)
        return reply(409, { error: "Start another session after 500 prints." });
      s.uploading = true;
      try {
        const frame = await body(req, MAX_SIDE * 2 + 20);
        check(frame.length > 20 && live === s);
        const cipher = createDecipheriv(
          "chacha20-poly1305",
          s.key,
          Buffer.from(id, "hex"),
          { authTagLength: 16 },
        );
        cipher.setAuthTag(frame.subarray(-16));
        const bytes = Buffer.concat([
          cipher.update(frame.subarray(0, -16)),
          cipher.final(),
        ]);
        const size = bytes.readUInt32BE();
        const front = bytes.subarray(4, 4 + size),
          back = bytes.subarray(4 + size);
        check(
          size === front.length &&
            size &&
            size <= MAX_SIDE &&
            back.length <= MAX_SIDE,
        );
        const frontType = imageType(front),
          backType = back.length ? imageType(back) : "";
        s.queue.push({ id, bytes, frontType, backType });
        s.results.set(id, "waiting");
        extend(s);
        return reply(200, progress());
      } finally {
        s.uploading = false;
      }
    } catch (err) {
      if (!res.headersSent)
        reply(err.status || 400, {
          error:
            "Transfer failed. Choose a JPEG, PNG or WebP up to 32 MiB per side and retry.",
        });
    }
  }
  async function handle({ req, res, path, json }) {
    expire();
    const op = path.slice("/api/phone/".length);
    if (op === "networks" && req.method === "GET") {
      const choices = container ? [] : networks();
      const ranked =
        networks === interfaces && choices.length > 1
          ? interfaces(await windowsRoutes())
          : choices;
      return json({ networks: ranked, container });
    }
    check(req.method === "POST", "Use the desktop controls.", 403);
    const value = (await body(req, 256)).toString();
    expire();
    if (op === "start") {
      check(
        !container && networks().some((n) => n.address === value),
        "Choose a private network on this PC.",
      );
      check(
        !live,
        "Another scan session is open. Finish it first or wait two minutes after closing its tab.",
        409,
      );
      const s = {
        owner: randomBytes(24).toString("hex"),
        token: randomBytes(24).toString("hex"),
        key: randomBytes(32),
        results: new Map(),
        queue: [],
        lastDesktop: now(),
        expires: now() + 10 * minute,
      };
      s.server = createServer(
        { requestTimeout: 60_000, headersTimeout: 10_000 },
        (req, res) => receive(s, req, res),
      );
      s.server.maxConnections = 12;
      live = s;
      try {
        await new Promise((resolve, reject) => {
          s.server.once("error", reject);
          s.server.listen(0, value, resolve);
        });
        check(live === s);
      } catch {
        close(s);
        check(
          false,
          "Could not start the receiver. Check your network and try again.",
          503,
        );
      }
      s.host = value + ":" + s.server.address().port;
      s.timer = setInterval(expire, 5000).unref();
      return json({
        owner: s.owner,
        url: "http://" + s.host + "/#" + s.token + "." + s.key.toString("hex"),
      });
    }
    check(
      live && live.owner === value,
      "Session ended. Start a new scan session.",
      410,
    );
    live.lastDesktop = now();
    if (op === "stop") {
      close();
      return json({ closed: true });
    }
    const target = op.match(/^(skip|receive)\/([a-f0-9]{24})$/);
    if (op === "state")
      return json({
        paired: !!live.device,
        pending: live.queue[0]?.id,
        waiting: live.queue.length,
        expires: live.expires,
      });
    const pending = live.queue.find((print) => print.id === target?.[2]);
    check(pending, "No print waiting.", 404);
    if (target[1] === "skip") {
      finish(pending.id, "skipped");
      return json({ skipped: true });
    }
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("X-Front-Type", pending.frontType);
    res.setHeader("X-Back-Type", pending.backType);
    res.end(pending.bytes);
  }
  return { handle, close, finish };
}
