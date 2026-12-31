import test from "node:test";
import assert from "node:assert/strict";
import { makeNegativeInverter } from "../src/negative-film.js";

function makeSample(width, height, pixelAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixelAt(x / (width - 1), y / (height - 1));
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

test("B&W negative inversion turns dense dark silver into bright highlights and clear film base into dark shadows", () => {
  // Positive scene increases brightness left -> right; negative has dark silver on right and clear base on left.
  const sample = makeSample(32, 32, (u) => {
    const neg = Math.round(230 - u * 190);
    return [neg, neg, neg];
  });
  const invert = makeNegativeInverter(sample, "bw-negative");
  const out = new Uint8ClampedArray(sample.data);
  invert(out);
  const leftShadow = out[0];
  const rightHighlight = out[(31) * 4];
  assert.ok(leftShadow < 25, `expected clear base to invert dark, got ${leftShadow}`);
  assert.ok(rightHighlight > 230, `expected dense silver to invert bright, got ${rightHighlight}`);
  assert.equal(out[0], out[1]);
  assert.equal(out[1], out[2]);
});

test("color negative inversion removes an orange C-41 film mask and restores distinct positive channel ordering", () => {
  // Simulate C-41 orange film base (242, 162, 112) modulated by scene exposure including a blue sky patch and red subject.
  const base = [242, 162, 112];
  const sample = makeSample(40, 40, (u, v) => {
    let scene;
    if (v < 0.35) scene = [0.22, 0.45, 0.88]; // blue sky
    else if (u > 0.55) scene = [0.86, 0.24, 0.2]; // red jacket
    else scene = [0.12 + u * 0.7, 0.12 + u * 0.7, 0.12 + u * 0.7]; // neutral gradient
    return base.map((b, c) => Math.round(b * Math.exp(-1.55 * scene[c])));
  });
  const invert = makeNegativeInverter(sample, "color-negative");
  const out = new Uint8ClampedArray(sample.data);
  invert(out);
  const skyIdx = (4 * 40 + 20) * 4;
  const jacketIdx = (28 * 40 + 32) * 4;
  assert.ok(out[skyIdx + 2] > out[skyIdx] + 35, `expected inverted sky blue > red (${out[skyIdx + 2]} vs ${out[skyIdx]})`);
  assert.ok(out[jacketIdx] > out[jacketIdx + 2] + 35, `expected inverted jacket red > blue (${out[jacketIdx]} vs ${out[jacketIdx + 2]})`);
});
