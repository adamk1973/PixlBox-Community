import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { withPrints } from "./helpers.js";

// A public sample print lying on a darker table, or a close-up without edges.
async function picture(page, closeUp) {
  const data = await page.evaluate(async (closeUp) => {
    const photo = new Image();
    photo.src = "/outing.jpg";
    await photo.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1400;
    canvas.height = 1100;
    const ctx = canvas.getContext("2d");
    if (closeUp) {
      ctx.drawImage(photo, 200, 150, 420, 330, 0, 0, 1400, 1100);
      return canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
    }
    ctx.fillStyle = "#3a2c22";
    ctx.fillRect(0, 0, 1400, 1100);
    ctx.translate(700, 550);
    ctx.rotate(0.03);
    ctx.fillStyle = "#fbf8f0";
    ctx.fillRect(-480, -345, 960, 690);
    ctx.drawImage(photo, -450, -317, 900, 635);
    return canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
  }, closeUp);
  return Buffer.from(data, "base64");
}

test("an import suggests dates from names, crops on request and can be left safely", async ({
  page,
}, info) => {
  await withPrints(
    page,
    [],
    async ({ base, saved, bytes, click, button, cards, fits }) => {
      const table = await picture(page, false);
      const files = [
        { name: "Picnic_front.jpg", buffer: table },
        {
          name: "Picnic_back.jpg",
          buffer: await readFile("public/place.jpg"),
        },
        { name: "Porch 1951.jpg", buffer: await picture(page, true) },
      ].map((file) => ({ ...file, mimeType: "image/jpeg" }));
      // Only the folder of the picnic has a year. The porch has one in its name.
      await page.evaluate(() =>
        Object.defineProperty(File.prototype, "webkitRelativePath", {
          get() {
            const folder = /Picnic/.test(this.name) ? "Lake 1940" : "Box 3";
            return folder + "/" + this.name;
          },
        }),
      );
      await click("Import a folder");
      const choose = page.locator("input[multiple]:not([webkitdirectory])");
      await choose.setInputFiles(files);
      const dates = page.getByLabel("Use folder years as dates");
      const crop = page.getByLabel("Crop and straighten automatically");
      await expect(dates).toBeChecked();
      await expect(crop).not.toBeChecked();
      await expect(page.getByText("Date: 1940")).toHaveCount(1);
      await dates.uncheck();
      await expect(page.getByText("Date: 1940")).toHaveCount(0);
      await dates.check();
      await crop.check();
      await fits();
      await page.screenshot({ path: info.outputPath("review.png") });

      // Back while it runs asks, and stopping keeps what was saved.
      let release;
      const held = new Promise((resolve) => (release = resolve));
      await page.route(
        "**/api/prints",
        async (route) => {
          await held;
          await route.continue();
        },
        { times: 1 },
      );
      await click("Import prints");
      await expect(page.getByText("Processing 1 of 2")).toBeVisible();
      await page.goBack();
      await expect(button("Keep importing")).toBeFocused();
      await click("Keep importing");
      release();
      await expect(
        page.getByText(/2 saved · 0 already imported · 0 failed/),
      ).toContainText("1 cropped automatically");
      await click("View archive");
      await expect(cards).toHaveCount(2);
      const prints = await saved();
      const picnic = prints.find((p) => p.title.startsWith("Picnic"));
      expect(picnic).toMatchObject({ taken: "1940", hasBack: 1 });
      expect(prints.find((p) => p.title === "Porch 1951").taken).toBe("");
      expect((await bytes(picnic.id, "original")).equals(table)).toBe(true);
      const size = await page.evaluate(
        async (src) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          return [image.naturalWidth, image.naturalHeight];
        },
        base + "/api/prints/" + picnic.id + "/scan",
      );
      expect(Math.abs(size[0] - 960)).toBeLessThan(25);
      expect(Math.abs(size[1] - 690)).toBeLessThan(25);

      // The saved crop is recognized when the photo is edited again.
      await cards.filter({ hasText: "Picnic" }).click();
      await click("Edit photo");
      await expect(page.getByText("Auto crop applied")).toBeVisible();
      await expect(page.getByText(/which never changes/)).toBeVisible();
      await click("Full photo");
      await click("Save changes");
      await expect(page.getByText(/Saved/)).toBeVisible();
    },
  );
});

const photo = (name, buffer) => ({ name, buffer, mimeType: "image/jpeg" });
const files = (page) => page.locator("input[multiple]:not([webkitdirectory])");

test("an import waits for a stopped server and names the side that failed", async ({
  page,
}, info) => {
  await withPrints(
    page,
    [],
    async ({ start, stop, saved, click, button, cards, fits }) => {
      const cover = await readFile("public/cover.jpg");
      await click("Import a folder");
      await files(page).setInputFiles([
        photo("Fair.jpg", cover),
        photo("Lake.jpg", await readFile("public/place.jpg")),
        photo("Porch.jpg", await readFile("public/outing.jpg")),
        photo("Tree.jpg", cover),
        photo("Tree_b.jpg", Buffer.alloc(0)),
      ]);
      await stop();
      await click("Import prints");
      const alert = page.getByRole("alert");
      await expect(alert).toHaveText(
        "PixlBox isn’t running. Start it again, then retry. Keep this page open.",
      );
      await expect(
        page.getByText("0 saved · 0 already imported · 0 failed · 4 paused"),
      ).toBeVisible();
      await fits();
      await page.screenshot({ path: info.outputPath("stopped.png") });
      await start();
      await click("Retry remaining");
      await expect(page.getByText(/3 saved .* 1 failed/)).toBeVisible();
      await expect(alert).toHaveText(
        "Tree_b.jpg · This file is empty. Choose another copy.",
      );
      await expect(button("Retry remaining")).toBeVisible();
      await click("Archive");
      await expect(cards).toHaveCount(3);
      expect(await saved()).toHaveLength(3);

      // Saving a print says the same and keeps the draft.
      await cards.first().click();
      // The server counts a line break as two characters. Say so before saving.
      // Typing this many lines is too slow in Chrome, so set them like a paste.
      await page.getByLabel("Notes").evaluate((field) => {
        const { set } = Object.getOwnPropertyDescriptor(
          HTMLTextAreaElement.prototype,
          "value",
        );
        set.call(field, "x\n".repeat(2700));
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await expect(alert).toContainText("Each line break counts as two");
      await expect(button("Save changes")).toBeDisabled();
      await page.getByLabel("Notes").fill("Vermont");
      await stop();
      await click("Save changes");
      await expect(alert).toContainText("PixlBox isn’t running");
      await start();
      await click("Save changes");
      await expect(page.getByText(/Saved “/)).toBeVisible();
    },
  );
});

test("files that cannot be imported are explained, and a batch names the bad one", async ({
  page,
}, info) => {
  await withPrints(page, [], async ({ click, button, fits }) => {
    await click("Import a folder");
    await files(page).setInputFiles([
      photo("IMG_1.HEIC", Buffer.from("x")),
      photo("old.tiff", Buffer.from("x")),
      photo(".DS_Store", Buffer.from("x")),
    ]);
    await expect(page.getByRole("alert")).toHaveText(
      "No photos PixlBox can import. Convert HEIC or TIFF files to JPEG first.",
    );
    await expect(page.getByText("Skipped items (2)")).toBeVisible();
    await expect(
      page.getByText("IMG_1.HEIC · HEIC file, convert it to JPEG first"),
    ).toBeVisible();
    await expect(button("View archive")).toHaveCount(0);
    await fits();
    await page.screenshot({ path: info.outputPath("unsupported.png") });

    await click("Archive");
    const cover = await readFile("public/cover.jpg");
    await page
      .locator("input[multiple]")
      .setInputFiles([
        photo("Fair.jpg", Buffer.alloc(0)),
        photo("Fair_a.jpg", cover),
        photo("Fair_b.jpg", cover),
      ]);
    await expect(page.getByRole("alert")).toHaveText(
      "Fair.jpg · This file is empty. Choose another copy.",
    );
    await expect(page.getByText(/use Import a folder/)).toBeVisible();
    await click("Skip print");
    await expect(page.getByLabel("Title")).toHaveValue("Fair_a");
    await expect(page.getByText(/use Import a folder/)).toBeVisible();
    await fits();
    await page.screenshot({ path: info.outputPath("pairs.png") });
  });
});
