import { test, expect } from "@playwright/test";
import { withPrints } from "./helpers.js";

test("date, annotate and trash a selection, and retry only what failed", async ({
  page,
}, info) => {
  const album = ["One", "Two", "Three", "Four"].map((title, i) => ({
    title,
    taken: i ? "" : "1941",
    notes: i ? "" : "Vermont",
  }));
  await withPrints(
    page,
    album,
    async ({ base, ids, save, saved, button, click, cards, fits }) => {
      const dialog = page.getByRole("dialog");
      const box = (name) => page.getByRole("checkbox", { name });
      const find = async (title) =>
        (await saved()).find((p) => p.title === title);
      await click("Select");
      await expect(button("Select all shown")).toBeFocused();
      await expect(button("Set date")).toBeDisabled();
      // Keyboard only, from the bar to the first checkbox.
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(box(/Four/)).toBeFocused();
      await page.keyboard.press("Space");
      await expect(page.getByText("1 selected")).toBeVisible();
      await box(/Four/).uncheck();
      await page.getByLabel("Search archive").fill("t");
      await expect(cards).toHaveCount(3);
      await page.getByLabel("Search archive").fill("");
      await click("Select all shown");
      await expect(page.getByText("4 selected")).toBeVisible();
      await box(/Two/).uncheck();
      await fits();
      await page.screenshot({ path: info.outputPath("selected.png") });

      // One print changes in another tab, and one save never arrives.
      await save({
        id: ids[3],
        title: "Four",
        taken: "",
        notes: "From another tab",
        version: 1,
      });
      await page.route("**/api/prints", (route) =>
        route.request().method() === "POST" &&
        route.request().postData().includes(ids[2])
          ? route.fulfill({ status: 500, json: { error: "Disk is full" } })
          : route.continue(),
      );
      await click("Set date");
      await expect(page.getByLabel("Date or year")).toBeFocused();
      await expect(dialog).toContainText("1 already has a date");
      await page.getByLabel("Date or year").fill("Summer '62");
      await expect(button("Use “Summer 1962”")).toBeVisible();
      await click("Use “Summer 1962”");
      await dialog.getByRole("button", { name: "Set date" }).click();
      await expect(dialog.getByRole("alert")).toContainText(
        "Date set on 1 print. 2 prints could not be changed.",
      );
      await expect(dialog).toContainText("Three Disk is full");
      await expect(dialog).toContainText("Four This print was saved elsewhere");
      await page.screenshot({ path: info.outputPath("partial.png") });
      await page.unroute("**/api/prints");
      const before = await find("One");
      await click("Retry 2 prints");
      await expect(page.getByText("Date set on 3 prints.")).toBeVisible();
      await expect(button("Select")).toBeFocused();
      const now = Object.fromEntries((await saved()).map((p) => [p.title, p]));
      expect(now.One).toEqual(before);
      expect(now.Four).toMatchObject({
        taken: "Summer 1962",
        notes: "From another tab",
      });
      expect(now.Three.taken).toBe("Summer 1962");
      expect(now.Two).toMatchObject({ taken: "", version: 1 });

      // A reply lost after a good save must not add the note twice.
      await click("Select");
      await box(/One/).check();
      await box(/Three/).check();
      await page.route("**/api/prints", async (route) => {
        if (
          route.request().method() !== "POST" ||
          !route.request().postData().includes(ids[0])
        )
          return route.continue();
        await route.fetch();
        await route.fulfill({ status: 502, json: { error: "Reply lost" } });
      });
      await click("Add note");
      await page.getByLabel("Text to add").fill("Box 4");
      await dialog.getByRole("button", { name: "Add note" }).click();
      await expect(dialog.getByRole("alert")).toContainText(
        "1 print could not",
      );
      await page.unroute("**/api/prints");
      await click("Close");
      await expect(page.getByText("1 selected")).toBeVisible();
      await expect(button("Add note")).toBeFocused();
      await click("Add note");
      await dialog.getByLabel("Text to add").fill("Porch");
      await page.route(
        "**/api/prints",
        async (route) => {
          await route.fetch();
          await route.fulfill({ status: 502, json: { error: "Reply lost" } });
        },
        { times: 1 },
      );
      await dialog.getByRole("button", { name: "Add note" }).click();
      await click("Retry 1 print");
      await expect(page.getByText(/Note added to 1 print/)).toBeVisible();
      expect((await find("One")).notes).toBe("Vermont\r\nBox 4\r\nPorch");
      expect((await find("Three")).notes).toBe("Box 4");

      await page.reload();
      await click("Select");
      await click("Select all shown");
      await box(/Two/).uncheck();
      await click("Move to Trash");
      await expect(button("Keep prints")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(button("Move to Trash")).toBeFocused();
      await click("Move to Trash");
      await dialog.getByRole("button", { name: "Move to Trash" }).click();
      await expect(page.getByText("3 prints moved to Trash.")).toBeVisible();
      await expect(cards).toHaveCount(1);
      await expect(
        page.getByRole("button", { name: "Trash (3)" }),
      ).toBeVisible();
      await page.goto(base + "/#/");
    },
  );
});
