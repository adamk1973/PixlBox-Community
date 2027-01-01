import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { withPrints } from "./helpers.js";

const face = (person, box) => ({ person, box, descriptor: Array(128).fill(0) });
const jpeg = async (name) =>
  new Blob([await readFile("public/" + name + ".jpg")], { type: "image/jpeg" });
const dimensions = async (page, url) =>
  page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, url);

test("rotate and enhance a saved print in place, with names following the photo", async ({
  page,
}, info) => {
  await withPrints(
    page,
    [{ title: "Fair", taken: "1941", file: "cover" }],
    async ({ ids, base, save, saved, bytes, button, click, cards, fits }) => {
      const [id] = ids;
      const original = await readFile("public/cover.jpg");
      const box = { x: 0.1, y: 0.2, width: 0.3, height: 0.2 };
      await save({
        id,
        title: "Fair",
        taken: "1941",
        notes: "",
        version: 1,
        faces: JSON.stringify([face("Jean", box)]),
      });
      await page.reload();
      const url = (kind) => base + "/api/prints/" + id + "/" + kind;
      const [width, height] = await dimensions(page, url("scan"));
      await cards.first().click();
      await click("Edit photo");
      await expect(page.getByText(/which never changes/)).toBeVisible();
      await expect(page.getByText(/Full photo/).first()).toBeVisible();
      await expect(button("Edit a copy")).toHaveCount(0);
      await fits();
      await page.screenshot({ path: info.outputPath("edit.png") });
      // Nothing has changed yet, so leaving asks nothing.
      await click("Keep saved scan");
      await expect(button("Edit photo")).toBeFocused();
      await expect(button("Edit a copy")).toBeVisible();
      await click("Edit photo");
      await click("Rotate");
      await click("Enhance");
      await page.getByRole("radio", { name: "Light enhance" }).check();
      await click("Done");
      await expect(page.getByText(/Light enhancement applied/)).toBeVisible();
      await page.goBack();
      await click("Keep editing");
      await page.route(
        "**/api/prints",
        (r) => r.fulfill({ status: 500, json: { error: "Test failure" } }),
        { times: 1 },
      );
      // This scan carries no edit note, so PixlBox asks first.
      await click("Save changes");
      await click("Replace saved scan");
      await expect(page.getByRole("alert")).toContainText("Test failure");
      await click("Save changes");
      await click("Replace saved scan");
      await expect(page.getByText("Saved “Fair” locally.")).toBeVisible();
      const [print, ...others] = await saved();
      expect(others).toEqual([]);
      expect(print).toMatchObject({ id, version: 3, people: "Jean" });
      expect((await bytes(id, "original")).equals(original)).toBe(true);
      expect(await dimensions(page, url("scan"))).toEqual([height, width]);
      // The list shows the new picture without a reload.
      const thumb = cards.first().locator("img");
      await expect(thumb).toHaveAttribute("src", /\?v=3$/);
      await expect
        .poll(() => thumb.evaluate((i) => i.naturalHeight > i.naturalWidth))
        .toBe(true);
      const [moved] = await (await fetch(base + "/api/people")).json();
      expect(moved.box.x).toBeCloseTo(0.6, 1);
      expect(moved.box.y).toBeCloseTo(0.1, 1);
      expect(moved.box.width).toBeCloseTo(0.2, 1);

      // Opening it again finds the turn and the colors that were saved.
      await cards.first().click();
      await click("Edit photo");
      await expect(page.getByText(/Light enhancement applied/)).toBeVisible();
      await expect(page.getByText(/which never changes/)).toBeVisible();
      await expect
        .poll(() =>
          page
            .getByAltText("Front of print")
            .evaluate((i) => i.naturalHeight > i.naturalWidth),
        )
        .toBe(true);
      await click("Archive");
      await expect(cards).toHaveCount(1);
    },
  );
});

test("an edit that cannot place the faces warns before clearing their names", async ({
  page,
}, info) => {
  await withPrints(
    page,
    [{ title: "Fair", file: "cover" }],
    async ({ ids, base, save, saved, bytes, button, click, cards }) => {
      const [id] = ids;
      const details = { id, title: "Fair", taken: "", notes: "" };
      // A scan cropped by hand. Its corners are not stored anywhere.
      const other = await jpeg("place");
      await save({
        ...details,
        version: 1,
        scan: other,
        thumb: other,
        faces: JSON.stringify([
          face("Jean", { x: 0.1, y: 0.1, width: 0.2, height: 0.2 }),
        ]),
      });
      const before = await bytes(id, "scan");
      await page.reload();
      await cards.first().click();
      await click("Edit photo");
      await expect(page.getByText(/Rotate turns this scan/)).toBeVisible();
      await click("Adjust crop");
      await click("Apply crop");
      await expect(page.getByText(/This starts again/)).toBeVisible();
      await click("Save changes");
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Jean");
      await expect(
        dialog.getByRole("button", { name: "Keep editing" }),
      ).toBeFocused();
      await page.screenshot({ path: info.outputPath("names.png") });
      await dialog.getByRole("button", { name: "Keep editing" }).click();
      expect((await bytes(id, "scan")).equals(before)).toBe(true);
      // Changing only the details keeps the saved scan and the names.
      await click("Keep saved scan");
      await page.getByRole("textbox", { name: "Notes" }).fill("Vermont");
      await click("Save changes");
      await expect(page.getByText(/Saved/)).toBeVisible();
      expect((await saved())[0].people).toBe("Jean");
      expect((await bytes(id, "scan")).equals(before)).toBe(true);
      await cards.first().click();
      await click("Edit photo");
      await click("Adjust crop");
      await click("Apply crop");
      await expect(button("Save changes")).toBeEnabled();
      await click("Save changes");
      await click("Replace saved scan");
      await expect(page.getByText(/Saved/)).toBeVisible();
      expect((await saved())[0].people).toBe(null);
      expect(await (await fetch(base + "/api/people")).json()).toEqual([]);
      const scan = await bytes(id, "scan");
      expect(scan.equals(before)).toBe(false);
      expect(
        (await bytes(id, "original")).equals(
          await readFile("public/cover.jpg"),
        ),
      ).toBe(true);
      // The downloaded scan carries its details. The stored one does not.
      await cards.first().click();
      const downloading = page.waitForEvent("download");
      await click("Scan");
      const download = await downloading;
      expect(download.suggestedFilename()).toBe("Fair-scan.jpg");
      const file = await readFile(await download.path());
      expect(file.includes("http://ns.adobe.com/xap/1.0/")).toBe(true);
      expect(file.includes("Vermont")).toBe(true);
      expect(scan.includes("http://ns.adobe.com/xap/1.0/")).toBe(false);
      expect(file.subarray(-5000).equals(scan.subarray(-5000))).toBe(true);
    },
  );
});

// How far two scans are apart, once the first is given some quarter turns.
const apart = (page, before, after, turns) =>
  page.evaluate(
    async ([before, after, turns]) => {
      const pixels = async (src, turns) => {
        const image = await createImageBitmap(
          new Blob([Uint8Array.from(atob(src), (c) => c.charCodeAt(0))]),
        );
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 64;
        const ctx = canvas.getContext("2d");
        ctx.translate(32, 32);
        ctx.rotate((turns * Math.PI) / 2);
        ctx.drawImage(image, -32, -32, 64, 64);
        return ctx.getImageData(0, 0, 64, 64).data;
      };
      const a = await pixels(before, turns);
      const b = await pixels(after, 0);
      return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
    },
    [before.toString("base64"), after.toString("base64"), turns],
  );

test("a scanner's corrected copy is turned as it is and never replaced without asking", async ({
  page,
}, info) => {
  await withPrints(
    page,
    [],
    async ({ saved, bytes, button, click, cards, fits }) => {
      const original = await readFile("public/cover.jpg");
      // A correction PixlBox cannot repeat.
      const corrected = Buffer.from(
        await page.evaluate(async () => {
          const image = new Image();
          image.src = "/cover.jpg";
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext("2d");
          ctx.filter = "brightness(1.02)";
          ctx.drawImage(image, 0, 0);
          return canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
        }),
        "base64",
      );
      await click("Import a folder");
      await page
        .locator("input[multiple]:not([webkitdirectory])")
        .setInputFiles(
          Object.entries({
            "Fair.jpg": original,
            "Fair_a.jpg": corrected,
          }).map(([name, buffer]) => ({
            name,
            buffer,
            mimeType: "image/jpeg",
          })),
        );
      await click("Import prints");
      await click("View archive");
      const [{ id }] = await saved();
      const first = await bytes(id, "scan");
      await cards.first().click();
      await click("Edit photo");
      await expect(page.getByText(/^Saved scan Rotate/)).toBeVisible();
      // The preview is the saved scan, and looking at it changes nothing.
      await expect(button("Save changes")).toBeEnabled();
      await page.screenshot({ path: info.outputPath("opened.png") });
      await click("Archive");
      await expect(cards).toHaveCount(1);
      expect((await bytes(id, "scan")).equals(first)).toBe(true);

      await cards.first().click();
      await click("Edit photo");
      await click("Rotate");
      await click("Save changes");
      await expect(page.getByText("Saved “Fair” locally.")).toBeVisible();
      const turned = await bytes(id, "scan");
      expect(turned.equals(first)).toBe(false);
      expect(await apart(page, first, turned, 1)).toBeLessThan(1);

      // Changing colors would lose the correction, so it asks and offers a copy.
      await cards.first().click();
      await click("Edit photo");
      await expect(page.getByText(/^Saved scan/)).toBeVisible();
      await click("Enhance");
      await page.getByRole("radio", { name: "B&W negative" }).check();
      await click("Done");
      await expect(page.getByText(/PixlBox asks before/)).toBeVisible();
      await click("Save changes");
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("This replaces your saved scan");
      await expect(
        dialog.getByRole("button", { name: "Keep editing" }),
      ).toBeFocused();
      await fits();
      await page.screenshot({ path: info.outputPath("replace.png") });
      await dialog.getByRole("button", { name: "Edit a copy" }).click();
      await expect(page.getByLabel("Title")).toHaveValue("Fair (copy)");
      await expect(page.getByText(/B&W negative/).first()).toBeVisible();
      await click("Save copy");
      await expect(cards).toHaveCount(2);
      expect((await bytes(id, "scan")).equals(turned)).toBe(true);
      const copy = (await saved()).find((p) => p.id !== id);
      expect((await bytes(copy.id, "original")).equals(original)).toBe(true);

      // The same dialog can also go ahead.
      await cards.filter({ hasNotText: "copy" }).click();
      await click("Edit photo");
      await click("Enhance");
      await click("Done");
      await click("Save changes");
      await click("Replace saved scan");
      await expect(page.getByText("Saved “Fair” locally.")).toBeVisible();
      expect((await bytes(id, "scan")).equals(turned)).toBe(false);
    },
  );
});

test("a hand-made crop and sliders are remembered and continue from the original", async ({
  page,
}) => {
  await withPrints(
    page,
    [{ title: "Fair", file: "cover" }],
    async ({ ids, saved, bytes, click, cards }) => {
      await cards.first().click();
      await click("Edit photo");
      await click("Adjust crop");
      const corner = page.getByRole("button", { name: "Top left corner" });
      for (let n = 0; n < 9; n++) await corner.press("Shift+ArrowRight");
      await click("Apply crop");
      await click("Enhance");
      await click("Manual");
      await page.getByRole("slider", { name: "Contrast" }).fill("40");
      await click("Done");
      await expect(page.getByText(/Custom adjustments/)).toBeVisible();
      await click("Save changes");
      await click("Replace saved scan");
      await expect(page.getByText(/Saved/)).toBeVisible();
      const first = await bytes(ids[0], "scan");
      await cards.first().click();
      await click("Edit photo");
      await expect(
        page.getByText(/Custom crop applied · Custom adjustments/),
      ).toBeVisible();
      await expect(page.getByText(/which never changes/)).toBeVisible();
      await click("Rotate");
      await click("Save changes");
      await expect(page.getByText(/Saved/)).toBeVisible();
      expect((await saved())[0].version).toBe(3);
      const second = await bytes(ids[0], "scan");
      expect(await apart(page, first, second, 1)).toBeLessThan(2);
    },
  );
});

test("Enhance fills the window when editing a saved print and a new one", async ({
  page,
}, info) => {
  await withPrints(
    page,
    [{ title: "Fair", file: "cover" }],
    async ({ base, click, cards }) => {
      const sizes = [
        [1366, 768],
        [683, 768],
        [390, 844],
        [844, 390],
      ];
      for (const step of ["Edit photo", "Edit a copy"]) {
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto("about:blank");
        await page.goto(base);
        await cards.first().click();
        await click(step);
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          await click("Enhance");
          const picture = await page.locator(".enhance-frame").boundingBox();
          const label = step + " " + width + "x" + height;
          expect(picture.width, label).toBeGreaterThan(width * 0.35);
          expect(picture.height, label).toBeGreaterThan(120);
          await expect(
            page.getByRole("button", { name: "Done", exact: true }),
          ).toBeInViewport({ ratio: 1 });
          await page.screenshot({
            path: info.outputPath(step + width + ".png"),
          });
          await page.keyboard.press("Escape");
        }
      }
    },
  );
});
