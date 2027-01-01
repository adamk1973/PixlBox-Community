import {
  developScan,
  fullFrame,
  hasCrop,
  remapFaces,
  scaled,
  scanSize,
} from "./imaging.js";

// The archive keeps the original and the finished scan, not the steps between
// them. Most scans are the full photo or the automatic crop, in one of four
// turns, so those can be recognized and reopened as they were. A crop adjusted
// by hand cannot, and the edit starts again from the full original.
const presets = [
  "natural",
  "light",
  "restore",
  "color-negative",
  "bw-negative",
];

function sample(image, size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  // Halve first. One large reduction would skip most of the pixels.
  const small = scaled(image, size * 4);
  ctx.drawImage(small, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

// How alike two pictures are, whatever their brightness, contrast or polarity.
export function likeness(a, b) {
  const gray = (data) => {
    const values = [];
    for (let i = 0; i < data.length; i += 4)
      values.push(0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]);
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    return values.map((v) => v - mean);
  };
  const [x, y] = [gray(a), gray(b)];
  const dot = (p, q) => p.reduce((sum, v, i) => sum + v * q[i], 0);
  return Math.abs(dot(x, y)) / Math.sqrt(dot(x, x) * dot(y, y) || 1);
}
function difference(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / (a.length * 0.75);
}

export async function findEdit({ small, corners, width, height }, scan) {
  const target = sample(scan, 32);
  const outlines = [fullFrame];
  if (hasCrop(corners)) outlines.push(corners);
  let best = null;
  for (const outline of outlines)
    for (let turns = 0; turns < 4; turns++) {
      const size = scanSize(width, height, outline, turns);
      // The same corners always give the same pixel size.
      if (
        Math.abs(size.width - scan.width) > 1 ||
        Math.abs(size.height - scan.height) > 1
      )
        continue;
      const { output } = await developScan(scaled(small, 500), {
        corners: outline,
        turns,
        enhance: "natural",
      });
      const score = likeness(sample(output, 32), target);
      if (score > (best?.score ?? 0.9))
        best = { corners: outline, turns, score };
    }
  if (!best) return null;
  const { corners: outline, turns } = best;
  // The same preset lands within about 2 levels of 255 on the sample prints,
  // and most manual slider changes land further away than that.
  let enhance = null,
    closest = 2.2;
  const colors = sample(scan, 48);
  for (const preset of presets) {
    const { output } = await developScan(scaled(small, 700), {
      corners: outline,
      turns,
      enhance: preset,
    });
    const apart = difference(sample(output, 48), colors);
    if (apart < closest) {
      closest = apart;
      enhance = preset;
    }
  }
  return { corners: outline, turns, enhance };
}

const samePoints = (a, b) =>
  a.every((p, i) => p.every((v, k) => Math.abs(v - b[i][k]) < 1e-6));
export const sameFrame = (a, b) =>
  a.turns === b.turns && samePoints(a.corners, b.corners);

// Face boxes are positions on the scan. Move them with the picture when the
// earlier crop is known. Otherwise, or outside the new crop, they are lost.
export function facesAfterEdit(faces, before, after) {
  if (before && sameFrame(before, after)) return { kept: faces, lost: [] };
  const kept = before ? remapFaces(faces, before, after) : [];
  const ids = new Set(kept.map((f) => f.descriptor));
  return { kept, lost: faces.filter((f) => !ids.has(f.descriptor)) };
}
