import { test, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { archive } from "../server.js";

test("save stays in reach, drafts survive and both sides can be enlarged", async ({
  page,
}, info) => {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-zoom-"));
  const server = archive({ directory }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const notes = page.getByRole("textbox", { name: "Notes", exact: true });
  const shot = (name) =>
    page.screenshot({ path: info.outputPath(name + ".png") });
  try {
    await page.goto("http://127.0.0.1:" + server.address().port);
    await button("Try a sample print").click();
    await page.getByAltText("Front of print").waitFor();
    await expect(button("Save print")).toBeInViewport({ ratio: 1 });
    await expect(button("Add back of print")).toBeInViewport({ ratio: 1 });
    await notes.fill("Summer at the fair");
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await expect(button("Save print")).toBeInViewport({ ratio: 1 });
    await button("Archive").click();
    await expect(button("Keep editing")).toBeFocused();
    await shot("guard");
    await page.keyboard.press("Escape");
    await expect(button("Archive")).toBeFocused();
    await expect(notes).toHaveValue("Summer at the fair");
    await button("Cancel").click();
    await button("Keep editing").click();
    await page
      .locator("fieldset input[type=file]")
      .setInputFiles("public/outing.jpg");
    await page.getByAltText("Back of print").waitFor();
    for (const side of ["Back", "Front"]) {
      await button(side).click();
      await button("Enlarge print").click();
      await expect(
        page.getByRole("dialog", { name: side + " of print" }),
      ).toBeVisible();
      await expect(button("Zoom out")).toBeDisabled();
      await button("Zoom in").click();
      const region = page.getByRole("region", { name: "Enlarged print" });
      await expect(region).toBeFocused();
      await expect(page.getByText("2×", { exact: true })).toBeVisible();
      expect(
        await region.evaluate(
          (el) => el.scrollWidth > el.clientWidth && el.scrollLeft > 0,
        ),
      ).toBe(true);
      await shot("zoom");
      await page.keyboard.press("Escape");
      await expect(button("Enlarge print")).toBeFocused();
    }
    await button("Save print").click();
    await expect(page.getByText("Both sides")).toBeVisible();
    await page.locator("input[type=file]").setInputFiles("public/cover.jpg");
    await page.getByLabel("Title").fill("At the fair");
    await button("Save print").click();
    await page.getByText("At the fair", { exact: true }).waitFor();
    const filter = page.getByLabel("Filter prints");
    const cards = page
      .getByRole("region", { name: "Prints", exact: true })
      .getByRole("button");
    await page.getByLabel("Sort prints").selectOption("title");
    await expect(cards.first()).toContainText("At the fair");
    await filter.selectOption("paired");
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText("Both sides");
    await filter.selectOption("front");
    await expect(cards.first()).toContainText("At the fair");
    await filter.selectOption("undated");
    await expect(cards).toHaveCount(1);
    await cards.first().click();
    await notes.fill("Leave me out");
    await button("Archive").click();
    await button("Discard changes").click();
    await cards.first().click();
    await expect(notes).toHaveValue("");
    await button("Archive").click();
    await page.getByLabel("Search archive").fill("Colorado");
    await button("Clear filters").click();
    await expect(cards).toHaveCount(2);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await page.close();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(directory, { recursive: true, force: true });
  }
});
