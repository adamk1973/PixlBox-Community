import { test, expect } from "@playwright/test";
import { mkdtemp, copyFile, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { archive } from "../server.js";
import { withPrints } from "./helpers.js";
import { ZipReader, BlobReader, Uint8ArrayWriter } from "@zip.js/zip.js";

test("empty Trash confirms all prints, protects changes, and stays empty after reload", async ({
  page,
}, info) => {
  const dir = await mkdtemp(join(tmpdir(), "pixlbox-trash-"));
  const server = archive({ directory: dir }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const post = (path, body) =>
    fetch(base + "/api/" + path, {
      method: "POST",
      headers: { "X-PixlBox": "1" },
      body,
    });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const ids = [];
  try {
    for (const [title, filename] of [
      ["Colorado", "place"],
      ["Fair", "cover"],
      ["Outing", "outing"],
    ]) {
      const id = crypto.randomUUID();
      ids.push(id);
      const file = new Blob([await readFile("public/" + filename + ".jpg")], {
        type: "image/jpeg",
      });
      const data = new FormData();
      for (const [key, value] of Object.entries({
        id,
        title,
        taken: "1940",
        notes: "",
        original: file,
        scan: file,
        thumb: file,
      }))
        data.set(key, value);
      expect((await post("prints", data)).ok).toBeTruthy();
      if (ids.length < 3)
        expect((await post("prints/" + id + "/trash", "1")).ok).toBeTruthy();
    }
    await page.goto(base);
    await click("Trash (2)");
    await expect(button("Empty Trash")).toBeEnabled();
    await page.screenshot({ path: info.outputPath("trash.png") });
    await page.getByText("Fair", { exact: true }).click();
    await expect(button("Restore")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(button("Restore")).toHaveCount(0);
    await expect(page.getByText("2 prints", { exact: true })).toBeVisible();
    await page.getByLabel("Search Trash").fill("Fair");
    await expect(button("Empty Trash")).toBeDisabled();
    await click("Clear search to see all of Trash");
    await click("Empty Trash");
    await expect(button("Cancel")).toBeFocused();
    await expect(page.getByRole("dialog")).toContainText("2 prints");
    await page.screenshot({ path: info.outputPath("empty-confirm.png") });
    await click("Cancel");
    await expect(button("Empty Trash")).toBeFocused();
    await click("Empty Trash");
    expect((await post("prints/" + ids[0] + "/restore", "2")).ok).toBeTruthy();
    await click("Delete forever");
    await expect(page.getByRole("alert")).toContainText("Trash changed");
    await click("Review Trash");
    await expect(page.getByText("1 print", { exact: true })).toBeVisible();
    await click("Empty Trash");
    await expect(page.getByRole("dialog")).toContainText("1 print");
    await page.route(
      "**/api/trash/empty",
      (r) => r.fulfill({ status: 503, json: { error: "Try again" } }),
      { times: 1 },
    );
    await click("Delete forever");
    await expect(page.getByRole("alert")).toContainText("Try again");
    await click("Delete forever");
    await expect(page.getByText("Trash is empty")).toBeVisible();
    await expect(page.getByText("1 print permanently deleted.")).toBeVisible();
    await page.reload();
    // Trash has its own address, so a reload stays here.
    await expect(page.getByText("Trash is empty")).toBeVisible();
    await click("Archive");
    await expect(button("Trash (0)")).toBeVisible();
    await expect(page.getByText("Colorado", { exact: true })).toBeVisible();
    await expect(page.getByText("Outing", { exact: true })).toBeVisible();
    await expect(page.getByText("Fair", { exact: true })).toHaveCount(0);
    await page.getByText("Outing", { exact: true }).click();
    await click("Delete");
    await click("Move to Trash");
    await click("Trash (1)");
    await page.getByText("Outing", { exact: true }).click();
    await click("Restore");
    await expect(page.getByText("Print restored.")).toBeVisible();
    await expect(page.getByText("Trash is empty")).toBeVisible();
  } finally {
    await page.close();
    server.close();
    server.closeAllConnections();
    await once(server, "close");
    await rm(dir, { recursive: true, force: true });
  }
});

test("Restore all follows the search and retries what failed", async ({
  page,
}, info) => {
  const titles = ["Fair one", "Fair two", "Lake"];
  await withPrints(
    page,
    titles.map((title) => ({ title })),
    async ({ base, ids, saved, click, button, cards, fits }) => {
      for (const id of ids)
        await fetch(base + "/api/prints/" + id + "/trash", {
          method: "POST",
          headers: { "X-PixlBox": "1" },
          body: "1",
        });
      await page.goto(base + "/#/trash");
      await page.reload();
      await page.getByLabel("Search Trash").fill("fair");
      await click("Restore all shown");
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Return 2 prints");
      await fits();
      await page.screenshot({ path: info.outputPath("restore-all.png") });
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(button("Restore all shown")).toBeFocused();
      await click("Restore all shown");
      await page.route("**/" + ids[0] + "/restore", (route) =>
        route.fulfill({ status: 500, json: { error: "Disk is full" } }),
      );
      await dialog.getByRole("button", { name: "Restore" }).click();
      await expect(dialog.getByRole("alert")).toHaveText(
        "1 print restored. 1 print could not be changed.",
      );
      await expect(dialog).toContainText("Fair one Disk is full");
      await page.screenshot({ path: info.outputPath("restore-failed.png") });
      await page.unroute("**/" + ids[0] + "/restore");
      await click("Retry 1 print");
      await expect(page.getByText("2 prints restored.")).toBeVisible();
      await expect(cards).toHaveCount(1);
      await click("Restore all");
      await dialog.getByRole("button", { name: "Restore" }).click();
      await expect(page.getByText("Trash is empty")).toBeVisible();
      expect((await saved()).every((print) => !print.removed)).toBe(true);
    },
  );
});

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
    await click("Import a folder");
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
    await click("Save to computer");
    await page.getByText("Advanced options").click();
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
    await click("Close export");
    await page.getByLabel("Search archive").fill("Fair");
    await click("Save to computer");
    const dialog = page.getByRole("dialog", { name: "Save to computer" });
    await expect(dialog).toContainText("1 print matching your filters");
    await expect(dialog.getByText("Export for Immich")).toBeHidden();
    await snap("pc-export");
    await page.route(
      "**/original?version=*",
      (route) => route.fulfill({ status: 409 }),
      { times: 1 },
    );
    await click("Choose folder");
    await expect(dialog.getByRole("alert")).toContainText("partial files");
    expect(problems).toHaveLength(1);
    expect(problems.shift()).toMatch(/^409 .*\/original\?version=/);
    await click("Choose folder");
    await expect(dialog.getByRole("status")).toContainText(
      "Saved and verified 1 print",
    );
    const photos = await page.evaluate(async () => {
      const dir = await navigator.storage.getDirectory();
      for await (const folder of dir.values()) {
        let notes;
        try {
          notes = await (
            await folder.getFileHandle("Photo notes.txt")
          ).getFile();
        } catch {
          continue;
        }
        const files = [await notes.text()];
        const photos = await folder.getDirectoryHandle("Photos");
        for await (const entry of photos.values()) {
          const text = await (await entry.getFile()).text();
          if (text.includes("ns.adobe.com/xap") !== /Front/.test(entry.name))
            throw new Error("Details belong on edited fronts only");
        }
        for (const d of ["Photos", "Originals"]) {
          const sub = await folder.getDirectoryHandle(d);
          for await (const entry of sub.values()) files.push(entry.name);
        }
        return files;
      }
    });
    expect(photos).toHaveLength(4);
    expect(photos.join(",")).toContain("0001 - Fair_Back.jpg");
    const downloading = page.waitForEvent("download");
    await click("Download ZIP");
    const zipData = await readFile(await (await downloading).path());
    const reader = new ZipReader(new BlobReader(new Blob([zipData])), {
      useWebWorkers: false,
    });
    const entries = await reader.getEntries();
    expect(entries).toHaveLength(4);
    for (const [ending, sample] of [
      ["_Original.jpg", "cover"],
      ["_Back.jpg", "place"],
    ]) {
      const record = entries.find((e) => e.filename.endsWith(ending));
      const bytes = await record.getData(new Uint8ArrayWriter());
      expect(
        Buffer.from(bytes).equals(await readFile("public/" + sample + ".jpg")),
      ).toBeTruthy();
    }
    await reader.close();
    await page.keyboard.press("Escape");
    await page.getByLabel("Search archive").fill("");
    await click("Add prints");
    await click("Import a folder");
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
    await click("Delete");
    await click("Keep print");
    await click("Delete");
    await click("Move to Trash");
    await click("Trash (1)");
    await page.getByText("Fair", { exact: true }).click();
    await expect(
      page.getByRole("dialog").getByAltText("Front of print"),
    ).toBeVisible();
    await click("Back");
    await expect(
      page.getByRole("dialog").getByAltText("Back of print"),
    ).toBeVisible();
    await snap("trash-print");
    await click("Close");
    await click("Archive");
    await page.reload();
    await click("Trash (1)");
    await page.getByText("Fair", { exact: true }).click();
    await click("Restore");
    await expect(page.getByText("Print restored.")).toBeVisible();
    await expect(page.getByText("Trash is empty")).toBeVisible();
    await click("Archive");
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
