import test from "node:test";
import assert from "node:assert/strict";
import { enhancePixels } from "../src/light-enhance.js";
import { defaultEdit } from "../src/imaging.js";

test("light enhancement protects highlights and keeps neutral tones neutral", () => {
  assert.equal(defaultEdit().enhance, "light");
  const pixels = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) pixels.set([i, i, i, 255], 4 * i);
  enhancePixels(pixels, 256, 1);
  for (let i = 0; i < 256; i++) {
    const [r, g, b, a] = pixels.subarray(4 * i, 4 * i + 4);
    assert.equal(r, g);
    assert.equal(g, b);
    assert.equal(a, 255);
    assert.ok(Math.abs(r - i) <= 6);
    if (i > 0 && i < 255) assert.ok(r > 0 && r < 255);
  }
});

test("clarity increases existing edge contrast and leaves flat texture quiet", () => {
  const w = 80,
    h = 40,
    pixels = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const l = (x < w / 2 ? 92 : 158) + ((x + y) % 2);
      pixels.set([l, l, l, 255], 4 * (y * w + x));
    }
  enhancePixels(pixels, w, h);
  const at = (x) => pixels[4 * (20 * w + x)];
  assert.ok(at(40) - at(39) > at(56) - at(23));
  assert.ok(Math.abs(at(12) - at(13)) <= 2);
});
