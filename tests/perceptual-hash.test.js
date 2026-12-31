import test from "node:test";
import assert from "node:assert/strict";
import { dHashFromRgba, duplicateKeys, hammingDistance } from "../src/perceptual-hash.js";
import { createHash } from "node:crypto";

test("large drive indexes still flag near duplicates", () => {
  const hashes = Array.from({ length: 2600 }, (_, i) =>
    createHash("sha256").update(String(i)).digest("hex").slice(0, 16));
  const near = (BigInt("0x" + hashes[0]) ^ 0x10101n).toString(16).padStart(16, "0");
  const matches = duplicateKeys([...hashes, near], h => h, h => h);
  assert.ok(matches.has(hashes[0]) && matches.has(near));
});

function renderPattern(width, height, fn) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = Math.max(0, Math.min(255, Math.round(fn(x / width, y / height))));
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return dHashFromRgba(data, width, height);
}

test("perceptual dHash groups rescaled and slightly re-exposed copies while keeping different scenes distinct", () => {
  const original = renderPattern(72, 64, (u, v) => 120 + 95 * Math.sin(u * 6.2) * Math.cos(v * 4.4));
  const rescaledAndBrightened = renderPattern(36, 32, (u, v) => 136 + 88 * Math.sin(u * 6.2) * Math.cos(v * 4.4));
  const differentScene = renderPattern(72, 64, (u, v) => (u > v ? 220 : 30) + 40 * Math.cos(u * 11));

  assert.equal(original.length, 16);
  assert.ok(hammingDistance(original, rescaledAndBrightened) <= 3);
  assert.ok(hammingDistance(original, differentScene) > 12);

  const items = [
    { id: "a", dHash: original },
    { id: "b", dHash: rescaledAndBrightened },
    { id: "c", dHash: differentScene },
  ];
  const flagged = duplicateKeys(items, (x) => x.id, (x) => x.dHash);
  assert.deepEqual([...flagged].sort(), ["a", "b"]);
});
