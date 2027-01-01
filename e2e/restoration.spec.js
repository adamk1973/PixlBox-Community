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
  const preset = (name) => page.getByRole("radio", { name, exact: true });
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
    const editor = page.getByRole("dialog", { name: "Enhance", exact: true });
    const adjust = button("Enhance");
    const visual = editor.locator("canvas");
    const pixels = () => visual.evaluate((c) => c.toDataURL("image/png"));
    const slider = (name) => editor.getByRole("slider", { name, exact: true });
    await adjust.click();
    await expect(button("Automatic")).toHaveAttribute("aria-pressed", "true");
    await expect(preset("Natural")).toBeChecked();
    await expect(editor.getByRole("radio")).toHaveCount(5);
    await expect(editor.getByRole("slider")).toHaveCount(0);
    await expect(button("Done")).toBeEnabled();
    await expect.poll(() => visual.evaluate((c) => c.width > 300)).toBe(true);
    const originalView = await pixels();
    await page.screenshot({ path: info.outputPath("automatic.png") });
    await preset("Light enhance").check();
    await expect.poll(pixels).not.toBe(originalView);
    await button("Before").click();
    await expect.poll(pixels).toBe(originalView);
    await preset("Light enhance").click();
    await expect.poll(pixels).not.toBe(originalView);
    await preset("Light enhance").press("ArrowDown");
    await expect(preset("Restore faded colors")).toBeChecked();
    await preset("Natural").check();
    await expect.poll(pixels).toBe(originalView);
    await button("Manual").click();
    await expect(editor.getByRole("slider")).toHaveCount(7);
    await slider("Brightness").press("End");
    await expect.poll(pixels).not.toBe(originalView);
    await button("Before").click();
    await expect.poll(pixels).toBe(originalView);
    await button("After").click();
    await expect.poll(pixels).not.toBe(originalView);
    await button("Reset sliders").click();
    await expect.poll(pixels).toBe(originalView);
    await button("Automatic").click();
    await preset("Restore faded colors").check();
    await expect.poll(pixels).not.toBe(originalView);
    await button("Manual").click();
    await expect(
      editor.getByText("Starting point", { exact: false }),
    ).toContainText("Restore faded colors");
    await slider("Contrast").press("PageUp");
    await expect(button("Done")).toBeEnabled();
    expect(await editor.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(
      true,
    );
    await page.screenshot({ path: info.outputPath("enhance.png") });
    await page.keyboard.press("Escape");
    await expect(adjust).toBeFocused();
    await expect(page.getByLabel("Title")).toHaveValue("Colorado test");
    await button("Rotate").click();
    await adjust.click();
    await expect(preset("Natural")).toBeChecked();
    await button("Manual").click();
    await expect(slider("Contrast")).toHaveValue("0");
    await button("Automatic").click();
    await preset("Color negative").check();
    await expect(button("Done")).toBeEnabled();
    await preset("B&W negative").check();
    await expect(button("Done")).toBeEnabled();
    await preset("Restore faded colors").check();
    await button("Manual").click();
    await slider("Brightness").press("PageUp");
    await slider("Sharpness").press("PageUp");
    await button("Done").click();
    await expect(page.getByText(/Custom adjustments/)).toBeVisible();
    await adjust.click();
    await expect(preset("Restore faded colors")).toBeChecked();
    await expect(
      editor.getByText("Manual adjustments are also applied."),
    ).toBeVisible();
    await preset("Light enhance").check();
    await button("Manual").click();
    await expect(slider("Brightness")).toHaveValue("20");
    await button("Reset sliders").click();
    await button("Automatic").click();
    await expect(preset("Light enhance")).toBeChecked();
    await expect(
      editor.getByText("Manual adjustments are also applied."),
    ).toHaveCount(0);
    await editor.getByRole("button", { name: "Cancel" }).click();
    await expect(editor).toHaveCount(0);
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
