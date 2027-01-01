import { test, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { archive } from "../server.js";

test("the private link unlocks one browser, and websites cannot open the archive", async ({
  page,
  browser,
}) => {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-access-ui-"));
  const access = "k".repeat(40);
  const server = archive({ directory, access }).listen(0, "127.0.0.1");
  // Browsers treat localhost and 127.0.0.1 as different sites.
  const website = createServer((req, res) => {
    res.setHeader("Content-Type", "text/html");
    res.end(`<a href="${base}">Open</a>`);
  }).listen(0, "localhost");
  await Promise.all([once(server, "listening"), once(website, "listening")]);
  const base = "http://127.0.0.1:" + server.address().port + "/";
  const locked = page.getByRole("heading", { name: "Open PixlBox again" });
  const other = await browser.newContext();
  try {
    await page.goto(base);
    await expect(locked).toBeVisible();
    await page.goto(base + "open?key=" + access);
    await expect(page).toHaveURL(base);
    await expect(
      page.getByRole("button", { name: "Try a sample print" }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Try a sample print" }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.cookie)).toBe("");
    await page.goto("http://localhost:" + website.address().port);
    await page.getByRole("link", { name: "Open" }).click();
    await expect(
      page.getByRole("heading", { name: "Open PixlBox yourself" }),
    ).toBeVisible();
    await expect(page.getByText(base.slice(0, -1))).toBeVisible();
    // PixlBox was restarted with another key while a draft was open.
    await page.goto(base);
    await page.getByRole("button", { name: "Try a sample print" }).click();
    await page.getByLabel("Title").fill("Draft");
    await page.context().clearCookies();
    await page.getByRole("button", { name: "Save print" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Your changes are still here. Open PixlBox again, then choose Save.",
    );
    const again = await page.context().newPage();
    await again.goto(base + "open?key=" + access);
    await again.close();
    await page.getByRole("button", { name: "Save print" }).click();
    await expect(page.getByText("Saved “Draft” locally.")).toBeVisible();
    const stranger = await other.newPage();
    await stranger.goto(base);
    await expect(
      stranger.getByRole("heading", { name: "Open PixlBox again" }),
    ).toBeVisible();
  } finally {
    await other.close();
    await page.close();
    for (const item of [server, website])
      await new Promise((resolve) => {
        item.close(resolve);
        item.closeAllConnections();
      });
    await rm(directory, { recursive: true, force: true, maxRetries: 4 });
  }
});
