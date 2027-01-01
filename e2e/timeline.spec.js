import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { archive } from "../server.js";

test("family timeline combines dates and confirmed names and returns to the same print", async ({
  page,
}, info) => {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-timeline-"));
  const server = archive({ directory }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const select = (name, value) =>
    page.getByRole("combobox", { name, exact: true }).selectOption(value);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  async function save(values) {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    const response = await fetch(base + "/api/prints", {
      method: "POST",
      headers: { "X-PixlBox": "1" },
      body: data,
    });
    expect(response.status).toBe(200);
  }
  try {
    for (const [file, title, taken] of [
      ["cover", "State fair", "September 1941"],
      ["outing", "Pie Town picnic", "October 1940"],
      ["place", "Colorado", "1940s"],
      ["place", "Mountain view", ""],
    ]) {
      const photo = new Blob([await readFile("public/" + file + ".jpg")], {
        type: "image/jpeg",
      });
      const fields = { id: crypto.randomUUID(), title, taken, notes: "" };
      await save({ ...fields, original: photo, scan: photo, thumb: photo });
      if (file === "cover") {
        const faces = [
          {
            person: "Sample, Jean",
            descriptor: Array(128).fill(0),
            box: { x: 0, y: 0, width: 0.1, height: 0.1 },
          },
        ];
        await save({ ...fields, version: "1", faces: JSON.stringify(faces) });
      }
    }
    await page.goto(base);
    await click("Timeline");
    const period = page.getByRole("region", { name: "1940s", exact: true });
    await expect(period.getByRole("button")).toHaveCount(3);
    await expect(period.getByRole("button").first()).toContainText(
      "Pie Town picnic",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath("timeline.png") });
    await select("Decade", "1940s");
    await select("Year", "1940");
    await select("Person", "Sample, Jean");
    await expect(
      page.getByText("No prints match these filters."),
    ).toBeVisible();
    await select("Year", "1941");
    const card = period.getByRole("button", { name: /State fair/ });
    await card.click();
    await expect(page.getByLabel("Date or year")).toHaveValue("September 1941");
    await click("Timeline");
    await expect(card).toBeFocused();
    await expect(
      page.getByRole("combobox", { name: "Year", exact: true }),
    ).toHaveValue("1941");
    await click("Clear filters");
    await select("Decade", "Undated");
    await expect(page.getByText("Mountain view")).toBeVisible();
    await click("Archive");
    await expect(page.getByLabel("Search archive")).toBeVisible();
  } finally {
    await page.close();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(directory, { recursive: true, force: true });
  }
});
