import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import jsQR from "jsqr";
import { archive } from "../server.js";

async function withArchive(page, run) {
  const directory = await mkdtemp(join(tmpdir(), "pixlbox-transfer-"));
  const server = archive({
    directory,
    phoneNetworks: () => [{ name: "Test Wi-Fi", address: "127.0.0.1" }],
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    await page.goto(base);
    await run(base);
  } finally {
    await page.close();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(directory, { recursive: true, force: true });
  }
}
const click = (page, name) =>
  page.getByRole("button", { name, exact: true }).click();
async function scanCode(page) {
  const pixels = await page.locator("svg.pair-code").evaluate(async (svg) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 360;
    const img = new Image();
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(svg)], {
        type: "image/svg+xml",
      }),
    );
    img.src = url;
    await img.decode();
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, 360, 360);
    URL.revokeObjectURL(url);
    return [
      ...ctx.getImageData(0, 0, 360, 360).data.filter((v, i) => i % 4 === 0),
    ];
  });
  const binary = new Uint8ClampedArray(360 * 360 * 4);
  for (let i = 0; i < pixels.length; i++)
    binary.set([pixels[i], pixels[i], pixels[i], 255], 4 * i);
  return jsQR(binary, 360, 360)?.data;
}

test("pair a phone, save two prints and stop the receiver", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(80000);
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  phone.on("pageerror", (e) => errors.push(e.message));
  try {
    await withArchive(page, async (base) => {
      await click(page, "Scan with phone");
      await expect(
        page.getByRole("button", { name: "Show QR code" }),
      ).toBeEnabled();
      await page.screenshot({ path: info.outputPath("session.png") });
      await click(page, "Show QR code");
      const link = await scanCode(page);
      expect(!!link).toBe(true);
      const origin = new URL(link).origin;
      for (const path of [
        "/api/prints",
        "/api/people",
        "/api/backup",
        "/api/phone/state",
      ]) {
        expect((await fetch(origin + path)).status).toBe(404);
      }
      await phone.goto(link);
      await expect(phone.getByText("Scan a print")).toBeVisible();
      await expect(page.getByText("Phone connected")).toBeVisible();
      await expect(phone).toHaveURL(origin + "/");
      for (let n = 0; n < 2; n++) {
        await phone
          .getByLabel("Front camera")
          .setInputFiles(n ? "public/cover.jpg" : "public/outing.jpg");
        await phone.getByAltText("Front preview").waitFor();
        if (!n) {
          await phone
            .getByLabel("Back library")
            .setInputFiles("public/place.jpg");
          await phone.getByAltText("Back preview").waitFor();
          await phone.screenshot({
            path: info.outputPath("handset.png"),
            fullPage: true,
          });
        }
        await click(phone, "Send to PC");
        await expect(phone.getByText("Check your PC")).toBeVisible();
        await expect(page.getByText("Review print")).toBeAttached({
          timeout: 12000,
        });
        await page.getByLabel("Title").fill("Box " + n);
        if (!n) {
          await click(page, "Back");
          await page.getByAltText("Back of print").waitFor();
          await click(page, "Front");
          await page.getByLabel("Date or year").fill("1940");
          await page.getByLabel("Use this date for the next print").check();
          await page.screenshot({ path: info.outputPath("review.png") });
          await page.route(
            "**/api/prints",
            (route) =>
              route.fulfill({ status: 500, json: { error: "Test failure" } }),
            { times: 1 },
          );
          await click(page, "Save & next");
          await expect(page.getByRole("alert")).toContainText("Test failure");
          await expect(phone.getByText("Check your PC")).toBeVisible();
        } else {
          await expect(page.getByLabel("Date or year")).toHaveValue("1940");
          await expect(
            page.getByRole("button", { name: "Add back of print" }),
          ).toBeVisible();
        }
        await click(page, "Save & next");
        await expect(phone.getByText(n + 1 + " saved on your PC")).toBeVisible({
          timeout: 10000,
        });
      }
      await click(page, "Finish session");
      await expect(page.getByText("Box 0", { exact: true })).toBeVisible();
      await expect
        .poll(async () =>
          fetch(origin).then(
            () => false,
            () => true,
          ),
        )
        .toBe(true);
      const { prints } = await (await fetch(base + "/api/prints")).json();
      expect(prints.length).toBe(2);
      for (const [kind, file] of [
        ["original", "outing"],
        ["back", "place"],
      ]) {
        const res = await fetch(
          base + "/api/prints/" + prints[1].id + "/" + kind,
        );
        expect(Buffer.from(await res.arrayBuffer())).toEqual(
          await readFile("public/" + file + ".jpg"),
        );
      }
      expect(errors).toEqual([]);
    });
  } finally {
    await phone.close();
  }
});

test("continuous review advances on save and supports skipping a file", async ({
  page,
}) => {
  await withArchive(page, async (base) => {
    await click(page, "Try a sample print");
    await click(page, "Save & add next");
    await page
      .locator("input[multiple]")
      .setInputFiles([
        "public/cover.jpg",
        "public/outing.jpg",
        "public/place.jpg",
      ]);
    await expect(page.getByLabel("Title")).toHaveValue("cover");
    await click(page, "Save & next");
    await expect(page.getByLabel("Title")).toHaveValue("outing");
    await click(page, "Skip print");
    await click(page, "Skip without saving");
    await expect(page.getByLabel("Title")).toHaveValue("place");
    await click(page, "Save & finish");
    await expect(page.getByText("3 saved locally.")).toBeVisible();
    const { prints } = await (await fetch(base + "/api/prints")).json();
    expect(prints.map((p) => p.title)).toEqual([
      "place",
      "cover",
      "Mount Sneffels, Colorado",
    ]);
  });
});
