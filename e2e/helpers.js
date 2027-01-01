import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { expect } from "@playwright/test";
import { archive } from "../server.js";

// A temporary archive with public sample prints, oldest first.
export async function withPrints(page, prints, run, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-ui-"));
  let server;
  async function start(port = 0) {
    server = archive({ directory, ...options }).listen(port, "127.0.0.1");
    await once(server, "listening");
  }
  const stop = () =>
    new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  await start();
  const base = "http://127.0.0.1:" + server.address().port;
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => {
    if (r.url().startsWith("http") && !r.url().startsWith(base + "/"))
      problems.push(r.url());
  });
  async function save(fields) {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    const response = await fetch(base + "/api/prints", {
      method: "POST",
      headers: { "X-PixlBox": "1" },
      body: data,
    });
    expect(response.status).toBe(200);
    return response.json();
  }
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tools = {
    base,
    save,
    button,
    stop,
    start: () => start(new URL(base).port),
    click: (name) => button(name).click(),
    cards: page
      .getByRole("region", { name: "Prints", exact: true })
      .locator(".card"),
    saved: async () =>
      (await (await fetch(base + "/api/prints")).json()).prints,
    bytes: async (id, kind) =>
      Buffer.from(
        await (
          await fetch(base + "/api/prints/" + id + "/" + kind)
        ).arrayBuffer(),
      ),
    // isMobile pages grow to fit, so compare with the size that was asked for.
    fits: async () =>
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(page.viewportSize().width),
  };
  try {
    const ids = [];
    for (const { file = "cover", ...print } of prints) {
      const photo = new Blob([await readFile("public/" + file + ".jpg")], {
        type: "image/jpeg",
      });
      const { id } = await save({
        id: crypto.randomUUID(),
        taken: "",
        notes: "",
        original: photo,
        scan: photo,
        thumb: photo,
        ...print,
      });
      ids.push(id);
    }
    await page.goto(base);
    await run({ ...tools, ids });
    expect(problems).toEqual([]);
  } finally {
    await page.close();
    if (server.listening) await stop();
    await rm(directory, { recursive: true, force: true });
  }
}
