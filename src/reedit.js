import { controls } from "./adjustments.js";
import {
  developScan,
  fullFrame,
  hasCrop,
  remapFaces,
  scaled,
  scanSize,
  validQuad,
} from "./imaging.js";

const presets = [
  "natural",
  "light",
  "restore",
  "color-negative",
  "bw-negative",
];

// A scan carries the edit that made it in a JPEG application block, which photo
// viewers ignore. It can never describe another scan, and the archive file and
// its backups stay as they are. null marks a scan that the original cannot
// reproduce, such as a scanner's own corrected copy.
const label = Uint8Array.from("PixlBox edit\0", (c) => c.charCodeAt(0));
export async function stampScan(scan, edit) {
  const text = new TextEncoder().encode(JSON.stringify({ v: 1, edit }));
  const length = 2 + label.length + text.length;
  const head = new Uint8Array(await scan.slice(0, 6).arrayBuffer());
  // JFIF readers expect their own block first.
  const at = head[3] === 0xe0 ? 4 + (head[4] << 8) + head[5] : 2;
  return new Blob(
    [
      scan.slice(0, at),
      Uint8Array.of(0xff, 0xef, length >> 8, length & 0xff),
      label,
      text,
      scan.slice(at),
    ],
    { type: scan.type },
  );
}
// Returns the edit, null when it cannot be repeated, or undefined when the scan
// was saved without a note.
export function readStamp(jpeg) {
  let at = 2;
  while (jpeg[at] === 0xff && jpeg[at + 1] >= 0xe0 && jpeg[at + 1] <= 0xef) {
    const end = at + 2 + (jpeg[at + 2] << 8) + jpeg[at + 3];
    const start = at + 4 + label.length;
    if (
      jpeg[at + 1] === 0xef &&
      label.every((byte, i) => jpeg[at + 4 + i] === byte)
    )
      try {
        const { v, edit } = JSON.parse(
          new TextDecoder().decode(jpeg.subarray(start, end)),
        );
        return v === 1 && validEdit(edit) ? edit : null;
      } catch {
        return null;
      }
    at = end;
  }
}
const validEdit = (edit) =>
  !!edit &&
  validQuad(edit.corners) &&
  [0, 1, 2, 3].includes(edit.turns) &&
  presets.includes(edit.enhance) &&
  Object.entries(edit.adjustments || {}).every(
    ([key, value]) =>
      controls.some(([name]) => name === key) && Math.abs(value) <= 100,
  );

// How the saved scan was made. A scan from an earlier version has no note. Most
// of those are the full photo or the automatic crop, in one of four turns, and
// can be recognized. "sure" is set only for an edit that was written down.
export async function savedEdit(photo, blob, bitmap) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const stamp = readStamp(bytes);
  if (stamp) return { ...stamp, sure: true };
  // An unchanged import needs no color guess. Browser downsampling can
  // otherwise make identical JPEGs appear to have different corrections.
  // Leave sure unset so replacing an unstamped scan still requires consent.
  if (stamp === undefined && photo.file.size === bytes.length) {
    const original = new Uint8Array(await photo.file.arrayBuffer());
    if (bytes.every((byte, i) => byte === original[i]))
      return { corners: fullFrame, turns: 0, enhance: "natural" };
  }
  const found = await findEdit(photo, bitmap);
  return found && stamp === null ? { ...found, enhance: null } : found;
}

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

export const samePoints = (a, b) =>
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
