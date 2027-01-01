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
async function checkLight(page) {
  await click(page, "Enhance");
  await expect(
    page.getByRole("radio", { name: "Light enhance" }),
  ).toBeChecked();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Enhance", exact: true }),
  ).toBeFocused();
}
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

test("phone setup keeps the suggested route simple and makes alternatives optional", async ({
  page,
}, info) => {
  await withArchive(page, async () => {
    let receiverStarts = 0;
    await page.route("**/api/phone/start", (route) => {
      receiverStarts++;
      return route.abort();
    });
    const networks = [
      { name: "Ethernet 3", address: "192.168.1.3" },
      { name: "Ethernet 4", address: "192.168.56.1" },
      { name: "vEthernet (WSL)", address: "172.25.80.1" },
    ];
    await page.route("**/api/phone/networks", (route) =>
      route.fulfill({ json: { networks } }),
    );
    await click(page, "Scan with phone");
    await expect(
      page.getByText("Using Ethernet", { exact: true }),
    ).toBeVisible();
    const list = page.getByLabel("PC connection");
    await expect(list).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Show QR code" }),
    ).toBeEnabled();
    await page.screenshot({ path: info.outputPath("pairing.png") });
    await page.getByText("Change network").click();
    await expect(list).toHaveValue(networks[0].address);
    await list.selectOption(networks[1].address);
    await page.getByText("Change network").click();
    await expect(page.getByText("Using Ethernet 4")).toBeVisible();
    await click(page, "This PC");
    networks.splice(0, networks.length, {
      name: "Wi-Fi 2",
      address: "192.168.1.9",
    });
    await click(page, "Phone");
    await expect(page.getByText("Using Wi-Fi")).toBeVisible();
    await expect(page.getByText("Change network")).toHaveCount(0);
    expect(receiverStarts).toBe(0);
  });
});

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
      await phone.screenshot({ path: info.outputPath("take.png") });
      for (let n = 0; n < 2; n++) {
        await phone
          .getByLabel("Front camera")
          .setInputFiles(n ? "public/cover.jpg" : "public/outing.jpg");
        await phone.getByAltText("Front preview").waitFor();
        const send = phone.getByRole("button", { name: "Send to PC" });
        await expect(send).toBeEnabled();
        await expect(send).toBeInViewport({ ratio: 1 });
        await expect(
          phone.getByRole("button", { name: /Take photo|Choose from photos/ }),
        ).toHaveCount(0);
        await expect(
          phone.getByRole("button", { name: "Delete", exact: true }),
        ).toBeVisible();
        if (!n) {
          await click(phone, "Retake");
          await click(phone, "Cancel");
          await click(phone, "Add back");
          await phone
            .getByLabel("Back library")
            .setInputFiles("public/place.jpg");
          await phone.getByAltText("Back preview").waitFor();
          await click(phone, "Edit back");
          await click(phone, "Remove back");
          await expect(phone.getByAltText("Back preview")).toHaveCount(0);
          await click(phone, "Add back");
          await phone
            .getByLabel("Back camera")
            .setInputFiles("public/place.jpg");
          await expect(send).toBeInViewport({ ratio: 1 });
          await phone.screenshot({
            path: info.outputPath("handset.png"),
            fullPage: true,
          });
        } else {
          await phone.screenshot({ path: info.outputPath("ready.png") });
          // A camera switch can leave the last status request failed.
          await phone.route("**/status", (route) => route.abort());
          await phone.evaluate(() =>
            document.dispatchEvent(new Event("visibilitychange")),
          );
          await expect(phone.getByRole("alert")).toContainText("Can’t reach");
          await expect(send).toBeEnabled();
          await expect(send).toBeInViewport({ ratio: 1 });
          await click(phone, "Send to PC");
          await expect(phone.getByRole("alert")).toContainText(
            "Send unconfirmed",
          );
          await expect(phone.getByAltText("Front preview")).toBeVisible();
          await phone.unroute("**/status");
          // Lose the response to a successful send. Status must recover it.
          await phone.route(
            "**/send",
            async (route) => {
              await route.fetch();
              await route.abort();
            },
            { times: 1 },
          );
        }
        await click(phone, "Send to PC");
        await expect(
          phone.getByText("1 print waiting for review on your PC"),
        ).toBeVisible();
        await expect(
          phone.getByRole("button", { name: "Take photo" }),
        ).toBeEnabled();
        await expect(page.getByText("Review print")).toBeAttached({
          timeout: 12000,
        });
        await page.getByLabel("Title").fill("Box " + n);
        await checkLight(page);
        await expect(page.getByLabel("Title")).toHaveValue("Box " + n);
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
          await expect(phone.getByText(/1 print waiting/)).toBeVisible();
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
      await page.getByText("Box 0", { exact: true }).click();
      await page.route(
        "**/original",
        (route) => route.fulfill({ status: 503 }),
        { times: 1 },
      );
      await click(page, "Edit a copy");
      await expect(page.getByRole("alert")).toContainText(
        "Could not open the original",
      );
      await click(page, "Edit a copy");
      await expect(page.getByLabel("Title")).toHaveValue("Box 0 (copy)");
      await expect(page.getByLabel("Date or year")).toHaveValue("1940");
      await checkLight(page);
      await click(page, "Back");
      await expect(page.getByAltText("Back of print")).toBeVisible();
      await click(page, "Front");
      await click(page, "Save copy");
      await expect(
        page.getByText("Box 0 (copy)", { exact: true }),
      ).toBeVisible();
      const records = (await (await fetch(base + "/api/prints")).json()).prints;
      expect(records).toHaveLength(3);
      expect(records.slice(1)).toEqual(prints);
      for (const [kind, file] of [
        ["original", "outing"],
        ["back", "place"],
      ]) {
        const copy = await fetch(
          base + "/api/prints/" + records[0].id + "/" + kind,
        );
        expect(
          Buffer.from(await copy.arrayBuffer()).equals(
            await readFile("public/" + file + ".jpg"),
          ),
        ).toBeTruthy();
      }
      expect(errors).toEqual([]);
    });
  } finally {
    await phone.close();
  }
});

test("delete an unsaved phone scan without saving it or losing a failed draft", async ({
  page,
  browser,
}, info) => {
  const phone = await browser.newPage({
    viewport: { width: 390, height: 710 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await withArchive(page, async (base) => {
      await click(page, "Scan with phone");
      await click(page, "Show QR code");
      await phone.goto(await scanCode(page));
      const take = () =>
        phone.getByLabel("Front camera").setInputFiles("public/cover.jpg");
      await take();
      await click(phone, "Delete");
      await click(phone, "Keep photo");
      await expect(phone.getByAltText("Front preview")).toBeVisible();
      await click(phone, "Delete");
      await click(phone, "Delete scan");
      await expect(phone.getByText(/Scan removed/)).toBeVisible();
      await take();
      await click(phone, "Add back");
      await phone.getByLabel("Back camera").setInputFiles("public/place.jpg");
      await click(phone, "Send to PC");
      await page.getByLabel("Title", { exact: true }).fill("Sample scan");
      for (const name of ["Delete", "Enhance", "Save & next"]) {
        await expect(
          page.getByRole("button", { name, exact: true }),
        ).toBeInViewport({ ratio: 1 });
      }
      await click(page, "Back");
      await click(page, "Enhance front");
      await expect(
        page.getByRole("radio", { name: "Light enhance" }),
      ).toBeChecked();
      await click(page, "Manual");
      await expect(page.getByRole("slider")).toHaveCount(7);
      await page.screenshot({ path: info.outputPath("controls.png") });
      await click(page, "Done");
      await expect(page.getByAltText("Front of print")).toBeVisible();
      await page.screenshot({ path: info.outputPath("review-delete.png") });
      await click(page, "Delete");
      await expect(page.getByRole("dialog")).toContainText("both sides");
      await click(page, "Keep editing");
      await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
        "Sample scan",
      );
      await page.route(
        "**/api/phone/skip/*",
        (r) => r.fulfill({ status: 503, json: { error: "Test error" } }),
        { times: 1 },
      );
      await click(page, "Delete");
      await click(page, "Delete scan");
      await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
        "draft is still here",
      );
      await expect(phone.getByText(/1 print waiting/)).toBeVisible();
      await click(page, "Delete scan");
      await expect(phone.getByText(/waiting for review/)).toHaveCount(0, {
        timeout: 9000,
      });
      await expect(
        phone.getByRole("button", { name: "Take photo" }),
      ).toBeEnabled();
      await expect(phone.getByText(/saved on your PC/)).toHaveCount(0);
      await click(page, "Finish session");
      expect(
        (await (await fetch(base + "/api/prints")).json()).prints,
      ).toHaveLength(0);
    });
  } finally {
    await phone.close();
  }
});

test("continuous review advances on save and supports deleting an unsaved scan", async ({
  page,
}) => {
  await withArchive(page, async (base) => {
    await click(page, "Try a sample print");
    await expect(page.locator('button[type="submit"]')).toHaveCount(1);
    await page.getByLabel("Add another after saving").check();
    await click(page, "Save & next");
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
    await click(page, "Delete");
    await click(page, "Delete scan");
    await expect(page.getByLabel("Title")).toHaveValue("place");
    await page.getByLabel("Finish after this print").check();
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

test("phone crops a print on a table, reports missed edges and saves adjusted corners", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(80000);
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const previews = page.getByAltText("Front of print", { exact: true });
  const title = page.getByLabel("Title", { exact: true });
  const size = () =>
    previews.evaluate((img) => [img.naturalWidth, img.naturalHeight]);
  const send = async (buffer) => {
    await phone
      .getByLabel("Front camera")
      .setInputFiles({ name: "print.png", mimeType: "image/png", buffer });
    await phone.getByAltText("Front preview").waitFor();
    await click(phone, "Send to PC");
    await expect(phone.getByText(/1 print waiting/)).toBeVisible();
    await previews.waitFor({ timeout: 12000 });
  };
  try {
    await withArchive(page, async (base) => {
      // A small tabletop scene with an inset public sample, plus a blank wall
      // with no edges. Both are generated in the isolated test browser.
      const [table, blank] = (
        await page.evaluate(async () => {
          const c = document.createElement("canvas");
          c.width = 1200;
          c.height = 900;
          const ctx = c.getContext("2d");
          ctx.fillStyle = "#48352a";
          ctx.fillRect(0, 0, 1200, 900);
          const plain = c.toDataURL();
          const photo = new Image();
          photo.src = "/outing.jpg";
          await photo.decode();
          ctx.translate(600, 450);
          ctx.rotate(-0.07);
          ctx.fillStyle = "#f7edda";
          ctx.fillRect(-420, -290, 840, 580);
          ctx.drawImage(photo, -395, -265, 790, 530);
          return [c.toDataURL(), plain];
        })
      ).map((data) => Buffer.from(data.split(",")[1], "base64"));
      await click(page, "Scan with phone");
      await click(page, "Show QR code");
      const code = await scanCode(page);
      await phone.goto(code);
      await send(table);
      await expect(page.getByText(/Auto crop applied/)).toBeVisible();
      await checkLight(page);
      await expect
        .poll(async () => {
          const [w, h] = await size();
          return Math.abs(840 - w) + Math.abs(580 - h);
        })
        .toBeLessThan(35);
      await title.fill("Test print");
      await page.screenshot({
        path: info.outputPath("autocrop.png"),
        fullPage: true,
      });
      await click(page, "Full photo");
      await expect.poll(size).toEqual([1200, 900]);
      await click(page, "Auto crop");
      await expect(page.getByText(/Auto crop applied/)).toBeVisible();
      await click(page, "Adjust crop");
      const handle = page.getByRole("button", { name: "Top left corner" });
      await expect(handle).toBeVisible();
      await page.screenshot({ path: info.outputPath("corners.png") });
      await handle.press("Escape");
      await expect(
        page.getByRole("dialog", { name: "Adjust crop" }),
      ).toBeHidden();
      await expect(
        page.getByRole("button", { name: "Adjust crop" }),
      ).toBeFocused();
      await click(page, "Save & next");
      await expect(phone.getByText("1 saved on your PC")).toBeVisible({
        timeout: 10000,
      });
      await send(blank);
      await expect(page.getByText(/No clear edges found/)).toBeVisible();
      await expect.poll(size).toEqual([1200, 900]);
      await click(page, "Rotate");
      await expect.poll(size).toEqual([900, 1200]);
      await click(page, "Adjust crop");
      const dialog = page.getByRole("dialog", { name: "Adjust crop" });
      await expect(dialog).toBeVisible();
      expect(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBeTruthy();
      const box = await dialog.locator("canvas").boundingBox();
      for (const [name, x, y] of [
        ["Top left", 0.1, 0.1],
        ["Top right", 0.9, 0.1],
        ["Bottom right", 0.9, 0.9],
        ["Bottom left", 0.1, 0.9],
      ]) {
        const b = await page
          .getByRole("button", { name: name + " corner" })
          .boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + x * box.width, box.y + y * box.height, {
          steps: 5,
        });
        await page.mouse.up();
      }
      await handle.press("Shift+ArrowRight");
      await click(page, "Apply crop");
      await expect(page.getByText(/Custom crop applied/)).toBeVisible();
      await expect
        .poll(async () => {
          const [w, h] = await size();
          return Math.abs(720 - w) + Math.abs(960 - h);
        })
        .toBeLessThan(15);
      await title.fill("Manual");
      await click(page, "Enhance");
      await click(page, "Manual");
      const brightness = page.getByRole("slider", { name: "Brightness" });
      await brightness.press("End");
      await expect(brightness).toHaveValue("100");
      await click(page, "Done");
      await expect(
        page.getByText(/Light enhancement applied.*Custom adjustments/),
      ).toBeVisible({
        timeout: 15000,
      });
      const previewRed = await previews.evaluate(async (image) => {
        await image.decode();
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.drawImage(image, 0, 0, 1, 1);
        return ctx.getImageData(0, 0, 1, 1).data[0];
      });
      await click(page, "Save & next");
      await expect(phone.getByText("2 saved on your PC")).toBeVisible({
        timeout: 10000,
      });
      await click(page, "Finish session");
      const { prints } = await (await fetch(base + "/api/prints")).json();
      for (const print of prints) {
        const path = base + "/api/prints/" + print.id;
        const original = Buffer.from(
          await (await fetch(path + "/original")).arrayBuffer(),
        );
        expect(
          original.equals(print.title === "Manual" ? blank : table),
        ).toBeTruthy();
        const dim = await page.evaluate(async (url) => {
          const img = new Image();
          img.src = url;
          await img.decode();
          return [img.width, img.height];
        }, path + "/scan");
        expect(
          Math.abs(dim[0] - (print.title === "Manual" ? 720 : 840)),
        ).toBeLessThan(20);
        if (print.title === "Manual") {
          // The uniform wall starts at red 0x48. Brightness +100 lifts it by 64.
          const red = await page.evaluate(async (url) => {
            const image = new Image();
            image.src = url;
            await image.decode();
            const ctx = document.createElement("canvas").getContext("2d");
            ctx.drawImage(image, 0, 0, 1, 1);
            return ctx.getImageData(0, 0, 1, 1).data[0];
          }, path + "/scan");
          expect(red).toBeGreaterThan(118);
          expect(red).toBeLessThan(148);
          expect(Math.abs(red - previewRed)).toBeLessThan(3);
        }
      }
    });
  } finally {
    await phone.close();
  }
});

test("scan a stack on the phone first, then review it on the PC in order", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(80000);
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await withArchive(page, async (base) => {
      await click(page, "Scan with phone");
      await click(page, "Show QR code");
      await phone.goto(await scanCode(page));
      const files = ["cover", "outing", "place"];
      for (const [n, file] of files.entries()) {
        await phone
          .getByLabel("Front camera")
          .setInputFiles("public/" + file + ".jpg");
        await click(phone, "Send to PC");
        await expect(
          phone.getByText(
            n ? n + 1 + " prints waiting for review" : "1 print waiting",
          ),
        ).toBeVisible();
      }
      await phone.screenshot({ path: info.outputPath("queue.png") });
      await expect(
        page.getByText(/2 more waiting from your phone/),
      ).toBeVisible({ timeout: 9000 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBeTruthy();
      await page.screenshot({ path: info.outputPath("review-queue.png") });
      const title = page.getByLabel("Title", { exact: true });
      await title.fill("First");
      // A print shot the same way follows the last turn until it is changed.
      await expect(page.getByText(/Turned/)).toHaveCount(0);
      await click(page, "Rotate");
      await click(page, "Save & next");
      await expect(title).toHaveValue(/Print 2/, { timeout: 20000 });
      await expect(page.getByText(/Turned like your last print/)).toBeVisible();
      for (let n = 0; n < 3; n++) await click(page, "Rotate");
      await expect(page.getByText(/Turned/)).toHaveCount(0);
      await expect(phone.getByText("1 saved on your PC")).toBeVisible();
      // Leaving early asks first and keeps the draft on screen.
      await click(page, "Finish session");
      await expect(page.getByRole("dialog")).toContainText("2 prints");
      await page.screenshot({ path: info.outputPath("finish-early.png") });
      await click(page, "Keep reviewing");
      await expect(title).toHaveValue(/Print 2/, { timeout: 20000 });
      await title.fill("Second");
      await click(page, "Save & next");
      await expect(title).toHaveValue(/Print 3/, { timeout: 20000 });
      await expect(phone.getByText("2 saved on your PC")).toBeVisible();
      await click(page, "Finish session");
      await expect(page.getByRole("dialog")).toContainText("1 print from");
      await expect(page.getByRole("dialog")).toContainText(
        "Your phone still holds it",
      );
      await click(page, "Finish anyway");
      await expect(page.getByText("2 saved locally.")).toBeVisible();
      // The phone still holds the print the PC never saved.
      const unsaved = phone.getByText("1 sent print may not be saved yet");
      await expect(unsaved).toBeVisible({ timeout: 12000 });
      await expect(phone.getByRole("alert")).toContainText(
        "The session may have ended",
      );
      await expect(
        phone.getByRole("heading", { name: "Reconnect to your PC" }),
      ).toBeVisible();
      await expect(
        phone.getByRole("button", { name: "Take photo" }),
      ).not.toHaveClass(/primary/);
      await unsaved.click();
      await phone.screenshot({ path: info.outputPath("unsaved.png") });
      const download = phone.waitForEvent("download");
      await phone.getByRole("link", { name: "Unsaved print 1_front" }).click();
      expect(await readFile(await (await download).path())).toEqual(
        await readFile("public/place.jpg"),
      );
      const { prints } = await (await fetch(base + "/api/prints")).json();
      expect(prints.map((p) => p.title)).toEqual(["Second", "First"]);
      for (const [n, file] of [
        [1, "cover"],
        [0, "outing"],
      ]) {
        const original = await fetch(
          base + "/api/prints/" + prints[n].id + "/original",
        );
        expect(Buffer.from(await original.arrayBuffer())).toEqual(
          await readFile("public/" + file + ".jpg"),
        );
      }
    });
  } finally {
    await phone.close();
  }
});
