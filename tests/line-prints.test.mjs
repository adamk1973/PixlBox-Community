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

// Glossy wood with strong grain, a lamp reflection along one side and a busy
// picture that runs to the edge of slightly curled paper.
test("finds a borderless, detailed print on grained wood with lamp glare", () => {
  const w = 640, h = 420, rgba = new Uint8ClampedArray(4 * w * h);
  const q = [[70, 40], [520, 34], [530, 366], [60, 372]];
  const noise = (x, y) => {
    const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = (x - 60) / 470;
      const top = 40 - 6 * t - 4 * Math.sin(Math.PI * t);
      const bottom = 372 - 6 * t + 4 * Math.sin(Math.PI * t);
      const left = 70 - 10 * (y - 40) / 332, right = 520 + 10 * (y - 34) / 332;
      let color;
      if (x >= left && x <= right && y >= top && y <= bottom) {
        const patch = 150 * noise(Math.floor(x / 5), Math.floor(y / 5));
        color = [40 + patch, 62 + patch, 78 + patch];
      } else {
        const grain = 16 * Math.sin(y / 2.5 + 2 * Math.sin(x / 90));
        const glare = 130 * Math.exp(-(((x - 300) / 90) ** 2) - ((y - 400) / 22) ** 2) * (0.5 + noise(x >> 2, y >> 2));
        color = [152 + grain + glare, 68 + grain + glare, 24 + grain / 2 + glare];
      }
      rgba.set([...color, 255], 4 * (y * w + x));
    }
  }
  const [quad] = findLinePrints(rgba, w, h, true);
  assert.ok(quad);
  quad.forEach(([x, y], i) =>
    assert.ok(Math.hypot(x * (w - 1) - q[i][0], y * (h - 1) - q[i][1]) < 7));
});
