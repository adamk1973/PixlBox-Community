import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { withPrints } from "./helpers.js";

const face = (person, box) => ({ person, box, descriptor: Array(128).fill(0) });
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
      await click("Save changes");
      await expect(page.getByRole("alert")).toContainText("Test failure");
      await click("Save changes");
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
      const other = new Blob([await readFile("public/place.jpg")], {
        type: "image/jpeg",
      });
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
      await expect(page.getByText(/are not stored/)).toBeVisible();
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
      await expect(button("Save changes")).toBeEnabled();
      await click("Save changes");
      await click("Save and remove names");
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
