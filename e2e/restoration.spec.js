import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { archive } from "../server.js";

test("preview, apply and download restored colors without changing the original", async ({
  page,
}, info) => {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-colors-"));
  const server = archive({ directory }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const button = (name) => page.getByRole("button", { name, exact: true });
  const compare = button("Compare colors");
  const dialog = page.getByRole("dialog", { name: "Compare colors" });
  const treatment = page.getByLabel("Color treatment");
  const external = [];
  page.on("request", (request) => {
    if (
      request.url().startsWith("http") &&
      !request.url().startsWith(origin + "/")
    )
      external.push(request.url());
  });
  try {
    await page.goto(origin);
    await button("Try a sample print").click();
    await page.getByLabel("Title").fill("Colorado test");
    await expect(compare.locator("img")).toHaveCount(2);
    await expect(treatment).toHaveValue("natural");
    await compare.click();
    await expect(dialog.getByRole("img")).toHaveCount(2);
    await dialog
      .getByRole("img")
      .evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
    expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(
      true,
    );
    await page.screenshot({ path: info.outputPath("restoration.png") });
    await page.keyboard.press("Escape");
    await expect(compare).toBeFocused();
    await expect(treatment).toHaveValue("natural");
    await button("Rotate").click();
    await compare.click();
    await button("Use restored colors").click();
    await expect(treatment).toHaveValue("restore");
    await button("Restored colors").click();
    await button("Use original colors").click();
    await expect(treatment).toHaveValue("natural");
    await treatment.selectOption("color-negative");
    await expect(compare).toHaveCount(0);
    await treatment.selectOption("restore");
    await button("Save print").click();
    await page.getByText("Colorado test", { exact: true }).click();
    const url = await page
      .getByText("Original", { exact: true })
      .getAttribute("href");
    await page.route(
      "**/api/prints/*/original",
      (route) => route.fulfill({ status: 503 }),
      { times: 1 },
    );
    await compare.click();
    await expect(dialog.getByRole("alert")).toContainText("original");
    await button("Try again").click();
    const downloaded = page.waitForEvent("download");
    await dialog.getByRole("link", { name: "Download restored copy" }).click();
    const restored = await readFile(await (await downloaded).path());
    expect([...restored.subarray(0, 3)]).toEqual([255, 216, 255]);
    const original = await readFile("public/place.jpg");
    expect(restored.equals(original)).toBe(false);
    const stored = await page.request.get(origin + url);
    expect((await stored.body()).equals(original)).toBe(true);
    expect(external).toEqual([]);
  } finally {
    await page.close();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(directory, { recursive: true, force: true });
  }
});
