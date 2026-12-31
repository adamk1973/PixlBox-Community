import test from "node:test";
import assert from "node:assert/strict";
import { findPrintCorners, refinePrintCorners } from "../src/print-edges.js";

// The white sheet does not fill the capture. Its far edges and the tabletop
// must not become corners of a print resting on it.
function fixture(width, height, corners) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = x / width,
        v = y / height;
      const inPrint = corners?.every(([a, b], i) => {
        const [c, d] = corners[(i + 1) % 4];
        return (c - a) * (v - b) - (d - b) * (u - a) >= 0;
      });
      const sheet = v > 0.09 - u * 0.04 && v < 0.9 - u * 0.02;
      const grain = Math.round(3 * Math.sin(y * 0.7 + x * 0.04));
      const rgb = inPrint
        ? v < 0.4
          ? [227, 211, 184]
          : [70 + (x % 69), 65 + (y % 90), 45 + ((x + y) % 120)]
        : sheet
          ? [222 + Math.round(8 * u), 219 + Math.round(9 * v), 215]
          : [115 + grain, 71 + grain, 40 + grain];
      pixels.set([...rgb, 255], 4 * (y * width + x));
    }
  return pixels;
}
for (const [label, width, height, corners] of [
  [
    "landscape print inside a portrait capture",
    180,
    240,
    [
      [0.17, 0.36],
      [0.83, 0.34],
      [0.86, 0.71],
      [0.17, 0.73],
    ],
  ],
  [
    "portrait print inside a landscape capture",
    240,
    180,
    [
      [0.37, 0.18],
      [0.62, 0.21],
      [0.59, 0.85],
      [0.34, 0.82],
    ],
  ],
  [
    "angled print with a distracting outer edge",
    220,
    210,
    [
      [0.25, 0.17],
      [0.87, 0.35],
      [0.73, 0.8],
      [0.14, 0.6],
    ],
  ],
  [
    "print that nearly fills the view",
    240,
    180,
    [
      [0.04, 0.13],
      [0.94, 0.12],
      [0.94, 0.84],
      [0.04, 0.85],
    ],
  ],
])
  test(label, () => {
    const result = findPrintCorners(
      fixture(width, height, corners),
      width,
      height,
    );
    assert.ok(result);
    for (let i = 0; i < 4; i++)
      assert.ok(
        Math.hypot(
          (result[i][0] - corners[i][0]) * width,
          (result[i][1] - corners[i][1]) * height,
        ) < 5,
      );
  });
test("a sheet edge crossing the frame does not create a photo", () => {
  assert.equal(findPrintCorners(fixture(170, 240, null), 170, 240), null);
});

test("fits the lower paper edge when a tapered shadow pulls one corner outward", () => {
  const width = 480,
    height = 360;
  const expected = [
    [80, 80],
    [400, 80],
    [400, 275],
    [80, 275],
  ];
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const onPrint = x >= 80 && x <= 400 && y >= 80 && y <= 275;
      const inShadow =
        x >= 80 && x <= 400 && y >= 275 && y < 275 + 9 * ((400 - x) / 320) ** 2;
      const rgb = onPrint
        ? [115 + (x % 90), 80, 62]
        : inShadow
          ? [72, 40, 83]
          : [224, 217, 211];
      pixels.set([...rgb, 255], (y * width + x) * 4);
    }
  }
  const guess = [
    [79, 79],
    [401, 79],
    [401, 277],
    [79, 285],
  ];
  const fit = refinePrintCorners(
    pixels,
    width,
    height,
    guess.map(([x, y]) => [x / (width - 1), y / (height - 1)]),
  );
  for (const [i, [x, y]] of fit.entries()) {
    assert.ok(
      Math.hypot(
        x * (width - 1) - expected[i][0],
        y * (height - 1) - expected[i][1],
      ) < 4,
    );
  }
});
