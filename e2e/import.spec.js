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
        { name: "Picnic 1940_front.jpg", buffer: table },
        {
          name: "Picnic 1940_back.jpg",
          buffer: await readFile("public/place.jpg"),
        },
        { name: "Porch.jpg", buffer: await picture(page, true) },
      ].map((file) => ({ ...file, mimeType: "image/jpeg" }));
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
      expect(prints.find((p) => p.title === "Porch").taken).toBe("");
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
