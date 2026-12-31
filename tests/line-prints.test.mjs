import test from "node:test";
import assert from "node:assert/strict";
import { findLinePrints } from "../src/line-prints.js";

const width = 480, height = 360;
function scene(prints, seam) {
  const rgba = new Uint8ClampedArray(4 * width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const onSeam = seam && Math.abs(y - 184 + 0.021 * x) < 2;
      let color = onSeam ? [88, 63, 53] : [181, 150, 122];
      for (const q of prints) {
        if (q.every(([a, b], i) => {
          const [c, d] = q[(i + 1) % 4];
          return (c - a) * (y - b) - (d - b) * (x - a) >= 0;
        })) color = [65 + 10 * Math.sin(x / 23), 97 + y % 40, 170 + x % 46];
      }
      rgba.set([...color, 255], 4 * (y * width + x));
    }
  }
  return rgba;
}
const left = [[35,65],[193,56],[200,173],[41,181]];
const right = [[282,138],[408,155],[388,313],[265,299]];
const one = [[111,89],[369,81],[377,271],[117,285]];
test("single-print fallback takes the larger print even when it is second on the page", () => {
  const [quad, other] = findLinePrints(scene([left, right], false), width, height, true);
  assert.equal(other, undefined);
  assert.ok(Math.abs(quad[0][0] * (width - 1) - right[0][0]) < 4);
});
for (const [label, prints, seam] of [
  ["finds two separate tilted prints", [left, right], false],
  ["fits the print where a tabletop seam meets both sides", [one], true],
  ["a seam with no print produces no crop", [], true],
  ["an empty frame produces no crop", [], false],
]) {
  test(label, () => {
    const result = findLinePrints(scene(prints, seam), width, height);
    assert.equal(result.length, prints.length);
    result.forEach((quad, i) => quad.forEach(([x,y], j) => {
      const [a,b] = prints[i][j];
      assert.ok(Math.hypot(x * (width - 1) - a, y * (height - 1) - b) < 4);
    }));
  });
}
