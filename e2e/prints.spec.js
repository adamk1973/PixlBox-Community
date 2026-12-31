import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { archive } from "../server.js";

test("local print workflow, failure and retry", async ({ page }, info) => {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-browser-"));
  const server = archive({ directory }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const issues = [];
  page.on("pageerror", (e) => issues.push(e.message));
  page.on("request", (r) => {
    if (r.url().startsWith("http") && !r.url().startsWith(base + "/"))
      issues.push(r.url());
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  async function checkView(name) {
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: info.outputPath(name + ".png"),
      fullPage: true,
    });
  }
  try {
    await page.goto(base);
    await expect(page.getByText("Try a sample print")).toBeVisible();
    await checkView("archive");
    await click("Try a sample print");
    await expect(page.getByAltText("Front of print")).toBeVisible();
    await click("Cancel");
    await page.locator('input[type="file"]').setInputFiles("public/cover.jpg");
    await expect(page.getByAltText("Front of print")).toBeVisible();
    await click("Auto crop");
    await click("Rotate");
    await page.getByLabel("Color treatment").selectOption("restore");
    await page.getByLabel("Title").fill("At the fair");
    await page.getByLabel("Date or year").fill("1941");
    await page.getByLabel("Notes").fill("Vermont");
    await expect(
      page.getByRole("button", { name: "Save print" }),
    ).toBeEnabled();
    await checkView("edit");
    await page.route(
      "**/api/prints",
      (route) =>
        route.fulfill({ status: 500, json: { error: "Test save failed" } }),
      { times: 1 },
    );
    await click("Save print");
    await expect(page.getByRole("alert")).toContainText("Test save failed");
    await expect(page.getByLabel("Notes")).toHaveValue("Vermont");
    await page.getByLabel("Title").press("Enter");
    await expect(page.getByText("Saved “At the fair” locally.")).toBeVisible();
    await page.reload();
    await page.getByLabel("Search archive").fill("missing");
    await expect(page.getByText("No prints match your search.")).toBeVisible();
    await page.getByLabel("Search archive").fill("1941 Vermont");
    await page.getByText("At the fair", { exact: true }).click();
    await page.locator('input[type="file"]').setInputFiles("public/outing.jpg");
    await expect(page.getByAltText("Back of print")).toBeVisible();
    await click("Save changes");
    await expect(page.getByText("Both sides")).toBeVisible();
    await page.reload();
    await page.getByText("At the fair", { exact: true }).click();
    for (const [side, filename] of [
      ["Front", "cover"],
      ["Back", "outing"],
    ]) {
      await click(side);
      const download = page.waitForEvent("download");
      await page.getByText("Original", { exact: true }).click();
      expect(await readFile(await (await download).path())).toEqual(
        await readFile("public/" + filename + ".jpg"),
      );
    }
    await checkView("pair");
    expect(issues).toEqual([]);
  } finally {
    await page.close();
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
