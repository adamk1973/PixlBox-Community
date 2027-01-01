import test from "node:test";
import assert from "node:assert/strict";
import { adjustPixels, controls, hasAdjustments } from "../src/adjustments.js";

function adjust(values) {
  const data = new Uint8ClampedArray(24 * 24 * 4);
  for (let p = 0; p < 24 * 24; p++) {
    const level = p % 24 < 12 ? 50 : 200;
    data.set([level + 15, level, level - 10, 197], p * 4);
  }
  adjustPixels(data, 24, 24, values);
  return data;
}

test("neutral settings preserve the image and all seven adjustments preserve alpha", () => {
  const original = adjust({});
  const zero = Object.fromEntries(controls.map(([key]) => [key, 0]));
  assert.equal(hasAdjustments(zero), false);
  assert.deepEqual(adjust(zero), original);
  for (const [key] of controls) {
    const result = adjust({ [key]: 50 });
    assert.notDeepEqual(result, original, key);
    for (let i = 3; i < result.length; i += 4) assert.equal(result[i], 197);
  }
});

test("shadows and highlights target opposite ends of the tonal range", () => {
  const base = adjust({}),
    light = adjust({ shadows: 75 }),
    dark = adjust({ highlights: -75 });
  const bright = 4 * 18;
  assert.ok(light[0] - base[0] > 20 && light[bright] - base[bright] < 3);
  assert.ok(base[bright] - dark[bright] > 20 && base[0] - dark[0] < 3);
  const gray = adjust({ saturation: -100 });
  assert.equal(gray[0], gray[1]);
  assert.equal(gray[1], gray[2]);
  const warm = adjust({ warmth: 30 });
  assert.ok(warm[0] > base[0] && warm[2] < base[2]);
});
