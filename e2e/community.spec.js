import { test, expect } from "@playwright/test";
import { mkdtemp, copyFile, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { archive } from "../server.js";

test("folder import, recognition and Trash round trip", async ({
  page,
}, info) => {
  test.setTimeout(150000);
  const dir = await mkdtemp(join(tmpdir(), "pixlbox-bulk-"));
  const source = await mkdtemp(join(tmpdir(), "pixlbox-pairs-"));
  const server = archive({ directory: dir }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => {
    if (r.url().startsWith("http") && !r.url().startsWith(base + "/"))
      problems.push(r.url());
  });
  page.on("response", (r) => {
    if (r.status() >= 400) problems.push(r.status() + " " + r.url());
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const snap = async (name) => {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(name + ".png"),
      fullPage: true,
    });
  };
  try {
    await copyFile("public/cover.jpg", join(source, "Fair_a.jpg"));
    await copyFile("public/place.jpg", join(source, "Fair_b.jpg"));
    await copyFile("public/outing.jpg", join(source, "Outing.jpg"));
    await page.goto(base);
    await click("Import");
    await page.locator("input[webkitdirectory]").setInputFiles(source);
    await expect(page.getByText("2 prints ready · 1 paired")).toBeVisible();
    await snap("folder");
    await click("Import prints");
    await expect(page.getByText(/2 saved · 0 already imported/)).toBeVisible();
    await click("View archive");
    await expect(page.getByText("Both sides")).toBeVisible();
    await snap("gallery");
    // Use Chromium's private temporary file system to exercise real file handles.
    await page.evaluate(() => {
      window.showDirectoryPicker = () => navigator.storage.getDirectory();
    });
    await page.getByText("Export for Immich").click();
    await click("Choose destination");
    await expect(page.getByText(/Saved 2 prints in/)).toBeVisible();
    const exported = await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const files = [];
      for await (const folder of root.values()) {
        for await (const entry of folder.values()) {
          const file = await entry.getFile();
          if (file.name.endsWith(".xmp")) {
            const doc = new DOMParser().parseFromString(
              await file.text(),
              "application/xml",
            );
            if (
              doc.querySelector("parsererror") ||
              !doc.getElementsByTagNameNS(
                "http://purl.org/dc/elements/1.1/",
                "description",
              ).length
            )
              throw new Error("Missing XMP description");
          }
          files.push(file.name);
        }
      }
      return files;
    });
    expect(exported).toHaveLength(6);
    expect(exported.filter((n) => n.endsWith("_back.jpg.xmp"))).toHaveLength(1);
    await click("Import");
    await page.locator("input[webkitdirectory]").setInputFiles(source);
    await click("Import prints");
    await expect(page.getByText(/0 saved · 2 already imported/)).toBeVisible();
    await click("View archive");
    await page.getByText("Fair", { exact: true }).click();
    await page.getByText("People on this print").click();
    await click("Find faces locally");
    await expect(
      page
        .getByText(/Save changes to keep|No faces found|could not|error/i)
        .first(),
    ).toBeVisible({ timeout: 100000 });
    await snap("people");
    expect(problems).toEqual([]);
    await expect(
      page.getByLabel("Name for face 1", { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Name for face 1", { exact: true }).fill("Sample");
    await click("Save changes");
    await expect(page.getByText(/Saved .* locally/)).toBeVisible();
    await page.reload();
    await page.getByLabel("Search archive").fill("sample");
    await page.getByText("Fair", { exact: true }).click();
    await click("Trash this print");
    await click("Move to Trash");
    await click("Trash (1)");
    await page.getByText("Restore · Fair").click();
    await expect(page.getByText("Print restored.")).toBeVisible();
    await expect(page.getByText("Both sides")).toBeVisible();
    expect(await readFile(join(source, "Fair_a.jpg"))).toEqual(
      await readFile("public/cover.jpg"),
    );
    expect(problems).toEqual([]);
  } finally {
    await page.close();
    // Drop speculative browser connections after closing the test page.
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(dir, { recursive: true, force: true });
    await rm(source, { recursive: true, force: true });
  }
});
