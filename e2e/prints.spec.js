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
    // A full-page picture fails in headless Chrome before the page has drawn once.
    await page.waitForFunction(() =>
      [...document.images].every((image) => image.complete),
    );
    await page.evaluate(
      () =>
        new Promise((drawn) =>
          requestAnimationFrame(() => requestAnimationFrame(drawn)),
        ),
    );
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
    await click("Enhance");
    await page.getByRole("radio", { name: "Restore faded colors" }).check();
    await click("Done");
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
      expect((await download).suggestedFilename()).toBe(
        "At the fair-" + side.toLowerCase() + ".jpg",
      );
      expect(await readFile(await (await download).path())).toEqual(
        await readFile("public/" + filename + ".jpg"),
      );
    }
    await checkView("pair");
    // Replace a wrong back. The saved one stays until the change is saved.
    await page.locator('input[type="file"]').setInputFiles("public/place.jpg");
    await expect(page.getByText(/Saving replaces the back/)).toBeVisible();
    await checkView("replace-back");
    await click("Save changes");
    await page.getByText("At the fair", { exact: true }).click();
    await click("Back");
    const replaced = page.waitForEvent("download");
    await page.getByText("Original", { exact: true }).click();
    expect(await readFile(await (await replaced).path())).toEqual(
      await readFile("public/place.jpg"),
    );
    await click("Archive");
    // A print without a back must not show its stored 0 as text.
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles("public/cover.jpg");
    await click("Save print");
    await page.getByText("cover", { exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Add back of print" }),
    ).toBeVisible();
    expect(
      await page
        .locator(".workspace")
        .evaluate((el) => /(^|\n)\s*0\s*(\n|$)/.test(el.innerText)),
    ).toBe(false);
    expect(issues).toEqual([]);
  } finally {
    await page.close();
    // Drop speculative browser connections after closing the test page.
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(directory, { recursive: true, force: true });
  }
});

test("handwriting needs a click, supports retry and leaves the suggestion for review", async ({
  page,
}) => {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-writing-"));
  let calls = 0;
  const server = archive({
    directory,
    key: "test-only",
    send: async () => {
      calls++;
      if (calls === 1) return new Response("", { status: 503 });
      return Response.json({
        status: "completed",
        output: [{ content: [{ type: "output_text", text: "At the fair" }] }],
      });
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.getByText("Try a sample print").click();
    await page
      .locator("fieldset input[type=file]")
      .setInputFiles("public/cover.jpg");
    const submit = page.getByRole("button", { name: "Send preview to OpenAI" });
    await expect(submit).toBeVisible();
    expect(calls).toBe(0);
    await submit.click();
    await expect(page.getByRole("alert")).toContainText("Transcription failed");
    await submit.click();
    await expect(page.getByText("At the fair", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Notes")).toHaveValue("");
    await page.getByRole("button", { name: "Append to notes" }).click();
    await expect(page.getByLabel("Notes")).toHaveValue("At the fair");
    await page.getByLabel("Notes").fill("Corrected");
    await page.getByRole("button", { name: "Save print" }).click();
    await expect(page.getByText("Both sides")).toBeVisible();
    expect(calls).toBe(2);
  } finally {
    await page.close();
    // Drop speculative browser connections after closing the test page.
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(directory, { recursive: true, force: true });
  }
});
