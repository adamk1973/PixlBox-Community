import test from "node:test";
import assert from "node:assert/strict";
import {
  makeColorRestorer,
  restoreFadedColors,
} from "../src/restore-colors.js";

function fixture(width, height, color) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data.set(color(x, y), 4 * (y * width + x));
  return { width, height, data };
}

test("restoration brings a faded, warm-cast print closer to known colors", async () => {
  const w = 192,
    h = 144;
  const clean = fixture(w, h, (x, y) => [
    (255 * x) / (w - 1),
    (255 * y) / (h - 1),
    255 * (1 - x / (w - 1)),
    255,
  ]);
  const faded = fixture(w, h, (x, y) => {
    const p = 4 * (y * w + x);
    return [
      90 + 0.6 * clean.data[p],
      74 + 0.55 * clean.data[p + 1],
      50 + 0.53 * clean.data[p + 2],
      255,
    ];
  });
  const error = (data) =>
    data.reduce((sum, v, i) => sum + Math.abs(v - clean.data[i]), 0);
  const before = error(faded.data);
  const ctx = {
    getImageData(x, y, width, rows) {
      return {
        data: faded.data.slice(4 * y * w, 4 * (y + rows) * w),
        width,
        height: rows,
      };
    },
    putImageData(
      image,
      x,
      y,
      _sx = 0,
      sy = 0,
      _width = w,
      rows = image.height,
    ) {
      faded.data.set(
        image.data.subarray(4 * sy * w, 4 * (sy + rows) * w),
        4 * (y + sy) * w,
      );
    },
  };
  await restoreFadedColors({ width: w, height: h, getContext: () => ctx });
  assert.ok(error(faded.data) < 0.48 * before);
  assert.ok(faded.data.every((v, i) => i % 4 !== 3 || v === 255));
});

test("flat channels stay stable, neutrals stay neutral, and strip boundaries agree", () => {
  const flat = fixture(60, 60, () => [198, 182, 159, 255]);
  assert.equal(makeColorRestorer(flat, flat.width, flat.height), null);
  const ramp = fixture(256, 75, (x) => [x, x, x, 255]);
  const restore = makeColorRestorer(ramp, ramp.width, ramp.height);
  const whole = ramp.data.slice(),
    strips = ramp.data.slice();
  restore(whole);
  const split = 31 * ramp.width * 4;
  restore(strips.subarray(0, split));
  restore(strips.subarray(split), 31);
  assert.deepEqual(whole, strips);
  for (let x = 0; x < 256; x++) {
    const i = x * 4;
    assert.equal(whole[i], whole[i + 1]);
    assert.equal(whole[i + 1], whole[i + 2]);
  }
  assert.equal(whole[0], 0);
  assert.equal(whole[4 * 255], 255);
});
