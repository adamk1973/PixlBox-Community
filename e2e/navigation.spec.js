import { test, expect } from "@playwright/test";
import { withPrints } from "./helpers.js";

const album = [
  { title: "Fair", taken: "1941" },
  { title: "Picnic", taken: "1940", file: "outing" },
  { title: "Lake", taken: "JUL 78", file: "place" },
];

test("views and prints have addresses, and Back never drops a change", async ({
  page,
}, info) => {
  await withPrints(page, album, async ({ base, ids, button, click, cards }) => {
    const title = page.getByLabel("Title", { exact: true });
    await cards.filter({ hasText: "Picnic" }).click();
    await expect(page).toHaveURL(base + "/#/print/" + ids[1]);
    await expect(page).toHaveTitle(/^Picnic/);
    await page.reload();
    await expect(title).toHaveValue("Picnic");
    await page.goBack();
    await expect(cards).toHaveCount(3);
    await expect(cards.filter({ hasText: "Picnic" })).toBeFocused();
    await page.goForward();
    await expect(title).toHaveValue("Picnic");

    // Unsaved changes ask first and survive the answer.
    await title.fill("Pie Town picnic");
    await page.goBack();
    await expect(button("Keep editing")).toBeFocused();
    await page.goBack();
    await expect(button("Keep editing")).toBeVisible();
    await page.screenshot({ path: info.outputPath("back.png") });
    await click("Keep editing");
    await expect(page).toHaveURL(base + "/#/print/" + ids[1]);
    await expect(title).toHaveValue("Pie Town picnic");
    await page.goBack();
    await page.keyboard.press("Escape");
    await expect(title).toHaveValue("Pie Town picnic");
    await page.goBack();
    await click("Discard changes");
    await expect(cards).toHaveCount(3);
    await expect(page).toHaveURL(/\/(#\/)?$/);

    // Saving steps back, so Back does not reopen the editor.
    await cards.filter({ hasText: "Picnic" }).click();
    await title.fill("Pie Town");
    await click("Save changes");
    await expect(page.getByText("Saved “Pie Town” locally.")).toBeVisible();
    await expect(page).toHaveURL(/\/(#\/)?$/);

    // The timeline opens its own prints and gets them back.
    await click("Timeline");
    await expect(page).toHaveURL(base + "/#/timeline");
    await page.reload();
    const seventies = page.getByRole("region", { name: "1970s" });
    await seventies.getByRole("button", { name: /Lake/ }).click();
    await page.goBack();
    await expect(seventies.getByRole("button", { name: /Lake/ })).toBeFocused();
    await page.goBack();
    await page.getByRole("button", { name: "Trash (0)" }).click();
    await page.reload();
    await expect(page.getByText("Trash is empty")).toBeVisible();
    await page.goBack();
    await expect(cards).toHaveCount(3);
    await page.goto(base + "/#/print/" + crypto.randomUUID());
    await expect(page.getByText(/isn’t in your archive/)).toBeVisible();
    await click("Go to your archive");
    await expect(cards).toHaveCount(3);
  });
});

test("Next and Previous follow the list, arrow keys included", async ({
  page,
}, info) => {
  await withPrints(
    page,
    album,
    async ({ base, ids, button, click, cards, fits }) => {
      const title = page.getByLabel("Title", { exact: true });
      await page.getByLabel("Sort prints").selectOption("title");
      await cards.first().click();
      await expect(title).toHaveValue("Fair");
      await expect(page.getByText("1 of 3")).toBeVisible();
      await expect(button("Previous print")).toBeDisabled();
      await page.keyboard.press("ArrowRight");
      await expect(title).toHaveValue("Lake");
      await expect(page).toHaveURL(base + "/#/print/" + ids[2]);
      await click("Next print");
      await expect(title).toHaveValue("Picnic");
      await expect(button("Next print")).toBeDisabled();
      await fits();
      await page.screenshot({ path: info.outputPath("pager.png") });
      await click("Previous print");
      await expect(title).toHaveValue("Lake");
      await expect(button("Previous print")).toBeFocused();

      // Arrows belong to the text field or an open dialog first.
      await title.press("ArrowLeft");
      await expect(title).toHaveValue("Lake");
      await click("Enlarge print");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("Escape");
      await expect(title).toHaveValue("Lake");

      await title.fill("Lake Sue");
      await click("Previous print");
      await click("Keep editing");
      await expect(title).toHaveValue("Lake Sue");
      await button("Next print").focus();
      await page.keyboard.press("ArrowLeft");
      await click("Discard changes");
      await expect(title).toHaveValue("Fair");

      // One Back returns to the list, at the last print on screen.
      await page.goBack();
      await expect(cards.first()).toBeFocused();
      await page.getByLabel("Search archive").fill("78");
      await cards.first().click();
      await expect(title).toHaveValue("Lake");
      await expect(button("Next print")).toHaveCount(0);

      await page.goBack();
      await click("Timeline");
      await page.getByRole("button", { name: /Picnic/ }).click();
      await page.keyboard.press("ArrowRight");
      await expect(title).toHaveValue("Fair");
      // The way back is named after the list it opens.
      await click("Timeline");
      await expect(page.getByRole("button", { name: /^Fair/ })).toBeFocused();
    },
  );
});

test("Back keeps an unsaved draft, a stack of files and a phone session", async ({
  page,
}) => {
  const network = {
    phoneNetworks: () => [{ name: "Test Wi-Fi", address: "127.0.0.1" }],
  };
  await withPrints(
    page,
    [],
    async ({ button, click, cards }) => {
      await click("Try a sample print");
      const notes = page.getByRole("textbox", { name: "Notes" });
      await notes.fill("From Jean");
      await page.goBack();
      await click("Keep editing");
      await expect(notes).toHaveValue("From Jean");
      await expect(button("Save print")).toBeEnabled();
      await click("Save print");
      await expect(cards).toHaveCount(1);
      await page.goForward();
      // The draft is gone once saved, so its place leads to the archive.
      await expect(cards).toHaveCount(1);

      const picker = page.locator("input[type=file]");
      await picker.setInputFiles(["public/cover.jpg", "public/outing.jpg"]);
      await expect(page.getByText("2 left to review")).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("dialog")).toContainText("2 prints have not");
      await click("Keep reviewing");
      await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
        "cover",
      );
      await page.goBack();
      await click("Finish anyway");
      await expect(cards).toHaveCount(1);

      let stops = 0;
      page.on("request", (r) => {
        if (r.url().endsWith("/api/phone/stop")) stops++;
      });
      await click("Add prints");
      await click("Scan with phone");
      await page.goBack();
      await expect(cards).toHaveCount(1);
      await click("Add prints");
      await click("Scan with phone");
      await click("Show QR code");
      await expect(page.locator("svg.pair-code")).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("dialog")).toContainText("disconnect");
      await click("Keep scanning");
      await expect(page.locator("svg.pair-code")).toBeVisible();
      expect(stops).toBe(0);
      await page.goBack();
      await page.getByRole("dialog").getByText("Finish session").click();
      await expect(cards).toHaveCount(1);
      await expect(page).toHaveURL(/\/(#\/)?$/);
      expect(stops).toBe(1);
    },
    network,
  );
});

test("the footer shows a version only when the server gives one", async ({
  page,
}) => {
  await withPrints(page, album.slice(0, 1), async () => {
    const footer = page.getByRole("contentinfo");
    await page.route("**/api/prints", async (route) => {
      const response = await route.fetch();
      const { app: _app, ...body } = await response.json();
      await route.fulfill({ json: body });
    });
    await page.reload();
    await expect(footer).toBeVisible();
    await expect(footer.getByRole("link", { name: "Releases" })).toHaveCount(0);
    await page.route("**/api/prints", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        json: { ...(await response.json()), app: { version: "9.8.7" } },
      });
    });
    await page.reload();
    await expect(footer).toContainText("PixlBox Community 9.8.7");
    const source = "https://github.com/adamk1973/PixlBox-Community";
    for (const [name, href] of [
      ["Releases", source + "/releases"],
      ["Free and open source", source],
      ["Prefer hosted? PixlBox Cloud", "https://pixlbox.app"],
    ]) {
      const link = footer.getByRole("link", { name, exact: true });
      await expect(link).toHaveAttribute("href", href);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });
});
