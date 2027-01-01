import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { archive } from "../server.js";

test("backup download, review, cancel and restore", async ({ page }, info) => {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-backup-ui-"));
  const server = archive({ directory }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog", {
    name: /Backup and restore|Review backup|Archive restored/,
  });
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath(name + ".png") });
  };
  try {
    await page.goto("http://127.0.0.1:" + server.address().port);
    await button("Backups").click();
    await snap("backups");
    await page.keyboard.press("Escape");
    await expect(button("Backups")).toBeFocused();
    await button("Try a sample print").click();
    await page.getByLabel("Title").fill("A weekend away");
    await button("Save print").click();
    await page.getByText("A weekend away", { exact: true }).waitFor();
    await button("Backups").click();
    const downloaded = page.waitForEvent("download");
    await button("Download backup").click();
    const file = await downloaded;
    const data = await readFile(await file.path());
    expect(file.suggestedFilename()).toMatch(/^PixlBox-.*\.sqlite$/);
    expect(data.subarray(0, 15).toString()).toBe("SQLite format 3");
    await button("Close backups").click();
    await page.getByText("A weekend away", { exact: true }).click();
    await page.getByLabel("Title").fill("Edited later");
    await button("Save changes").click();
    await page.getByText("Edited later", { exact: true }).waitFor();
    await button("Backups").click();
    const choose = async (buffer) => {
      const picked = page.waitForEvent("filechooser");
      await button("Choose backup").click();
      await (
        await picked
      ).setFiles({
        name: file.suggestedFilename(),
        mimeType: "application/octet-stream",
        buffer,
      });
    };
    await choose(Buffer.from("This is not a backup."));
    await expect(dialog.getByRole("alert")).toContainText("valid PixlBox");
    await choose(data);
    await button("Cancel restore").waitFor();
    await snap("restore-review");
    await button("Cancel restore").click();
    await expect(page.getByText("Edited later", { exact: true })).toBeVisible();
    await choose(data);
    await button("Replace archive").click();
    await expect(dialog.getByRole("heading")).toHaveText("Archive restored");
    await snap("restore-success");
    await button("View restored archive").click();
    await expect(
      page.getByText("A weekend away", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Edited later", { exact: true })).toHaveCount(
      0,
    );
  } finally {
    await page.close();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(directory, { recursive: true, force: true, maxRetries: 4 });
  }
});
