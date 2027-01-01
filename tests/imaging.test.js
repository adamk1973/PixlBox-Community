import test from "node:test";
import assert from "node:assert/strict";
import {
  fullFrame,
  canAutoCrop,
  validQuad,
  homography,
  remapFaces,
} from "../src/imaging.js";
test("phone scans only auto-crop a distinct print inside the frame", () => {
  assert.equal(canAutoCrop(fullFrame), false);
  assert.equal(canAutoCrop(null), false);
  assert.equal(
    canAutoCrop([
      [0.2, 0.2],
      [0.3, 0.2],
      [0.3, 0.3],
      [0.2, 0.3],
    ]),
    false,
  );
  assert.equal(
    canAutoCrop([
      [0, 0.1],
      [0.8, 0.1],
      [0.8, 0.8],
      [0, 0.8],
    ]),
    false,
  );
  assert.equal(
    canAutoCrop([
      [0.12, 0.15],
      [0.9, 0.1],
      [0.89, 0.85],
      [0.1, 0.9],
    ]),
    true,
  );
});
test("retains a named face through rotation and drops a face outside a new crop", () => {
  const before = { corners: fullFrame, turns: 0 },
    face = { group: "Rose", box: { x: 0.1, y: 0.2, width: 0.2, height: 0.1 } };
  const [rotated] = remapFaces([face], before, { ...before, turns: 1 });
  assert.equal(rotated.group, "Rose");
  assert.ok(
    Math.abs(rotated.box.x - 0.7) < 1e-8 &&
      Math.abs(rotated.box.y - 0.1) < 1e-8,
  );
  assert.deepEqual(
    remapFaces([face], before, {
      corners: [
        [0.5, 0],
        [1, 0],
        [1, 1],
        [0.5, 1],
      ],
      turns: 0,
    }),
    [],
  );
});
test("perspective correction maps all corners onto the selected print", () => {
  const quad = [
      [21, 7],
      [195, 30],
      [168, 137],
      [9, 119],
    ],
    matrix = homography(quad);
  fullFrame.forEach(([u, v], i) => {
    const [a, b, c, d, e, f, g, h] = matrix,
      den = g * u + h * v + 1;
    assert.ok(
      Math.hypot(
        (a * u + b * v + c) / den - quad[i][0],
        (d * u + e * v + f) / den - quad[i][1],
      ) < 1e-8,
    );
  });
});
test("crossed, out-of-frame and degenerate print selections are rejected", () => {
  assert.ok(validQuad(fullFrame));
  for (const bad of [
    [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
    ],
    [
      [-0.1, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    [
      [0, 0],
      [0, 0],
      [1, 1],
      [0, 1],
    ],
  ])
    assert.equal(validQuad(bad), false);
});
