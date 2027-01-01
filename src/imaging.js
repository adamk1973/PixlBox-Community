import { findPrintCorners, refinePrintCorners } from "./print-edges.js";
import { findLinePrints, linePreviewSize } from "./line-prints.js";
import { lightEnhance, processStrips } from "./light-enhance.js";
import { adjustPixels, hasAdjustments } from "./adjustments.js";
import { dHashFromRgba } from "./perceptual-hash.js";

export const fullFrame = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
export const defaultEdit = () => ({
  corners: fullFrame.map((p) => [...p]),
  turns: 0,
  enhance: "light",
});
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function validQuad(points) {
  if (
    !Array.isArray(points) ||
    points.length !== 4 ||
    points.some(
      (p) =>
        !Array.isArray(p) ||
        p.length !== 2 ||
        p.some((v) => !Number.isFinite(v) || v < 0 || v > 1),
    )
  )
    return false;
  return points.every((a, i) => {
    const b = points[(i + 1) % 4],
      c = points[(i + 2) % 4];
    return (
      (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0.004
    );
  });
}
export async function decode(blob) {
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    throw new Error(
      "This image could not be opened. Try a JPEG, PNG, or WebP photo.",
    );
  }
}
export function checkPhotoFile(file) {
  if (!file.size) throw new Error("This file is empty. Choose another copy.");
  if (file.size > 32 * 1024 * 1024)
    throw new Error("Choose an image of 32 MiB or less.");
}
function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
export function scaled(bitmap, limit) {
  const width = bitmap.videoWidth || bitmap.naturalWidth || bitmap.width;
  const height = bitmap.videoHeight || bitmap.naturalHeight || bitmap.height;
  const ratio = Math.min(1, limit / Math.max(width, height));
  const c = canvas(
    Math.max(1, Math.round(width * ratio)),
    Math.max(1, Math.round(height * ratio)),
  );
  c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
  return c;
}
export function toJpeg(c, quality = 0.94) {
  return new Promise((resolve, reject) =>
    c.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not create the scan."))),
      "image/jpeg",
      quality,
    ),
  );
}
export function hasCrop(corners) {
  return validQuad(corners) && corners.some((p, i) => distance(p, fullFrame[i]) > 0.001);
}

// Avoid auto-selecting small objects inside an image or cutting off one edge
// of a print that extends beyond the camera frame. Leave these for review.
export function canAutoCrop(points) {
  if (!hasCrop(points)) return false;
  const area = points.reduce((sum, [x, y], i) => {
    const [u, v] = points[(i + 1) % 4];
    return sum + x * v - y * u;
  }, 0) / 2;
  return area >= 0.15 && points.every(([x, y]) => x > 0 && y > 0 && x < 1 && y < 1);
}
export function detectPrints(bitmap, largestOnly = false) {
  const c = scaled(bitmap, linePreviewSize);
  const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
  return findLinePrints(data, c.width, c.height, largestOnly).filter(validQuad);
}
export function detectPrint(bitmap) {
  const c = scaled(bitmap, 384);
  const pixels = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  const outline = findPrintCorners(pixels, c.width, c.height);
  const corners = validQuad(outline) ? outline : detectPrints(bitmap, true)[0];
  if (!corners) return fullFrame;
  const still = scaled(bitmap, 1024);
  const detail = still
    .getContext("2d")
    .getImageData(0, 0, still.width, still.height);
  const refined = refinePrintCorners(
    detail.data,
    still.width,
    still.height,
    corners,
  );
  return validQuad(refined) ? refined : corners;
}
function colorFilter(src) {
  const c = scaled(src, 180),
    data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  const levels = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4)
    levels[
      Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])
    ]++;
  const count = c.width * c.height;
  let sum = 0,
    lo = 0,
    hi = 255;
  for (let v = 0; v < 256; v++) {
    sum += levels[v];
    if (sum < count * 0.025) lo = v;
    if (sum >= count * 0.98) {
      hi = v;
      break;
    }
  }
  const contrast = clamp(235 / Math.max(1, hi - lo), 1, 1.18);
  const brightness = clamp(1 + (126 - (hi + lo) / 2) / 900, 0.95, 1.1);
  return (
    "brightness(" + brightness + ") contrast(" + contrast + ") saturate(1.035)"
  );
}
// Map a unit square to a four-corner projective quadrilateral.
export function homography([a, b, c, d]) {
  const dx1 = b[0] - c[0],
    dx2 = d[0] - c[0],
    dy1 = b[1] - c[1],
    dy2 = d[1] - c[1];
  const sx = a[0] - b[0] + c[0] - d[0],
    sy = a[1] - b[1] + c[1] - d[1],
    den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den,
    h = (dx1 * sy - sx * dy1) / den;
  return [
    b[0] - a[0] + g * b[0],
    d[0] - a[0] + h * d[0],
    a[0],
    b[1] - a[1] + g * b[1],
    d[1] - a[1] + h * d[1],
    a[1],
    g,
    h,
  ];
}
function project(m, [u, v]) {
  const den = m[6] * u + m[7] * v + 1;
  return [
    (m[0] * u + m[1] * v + m[2]) / den,
    (m[3] * u + m[4] * v + m[5]) / den,
  ];
}
function unproject(m, [x, y]) {
  const a = m[0] - x * m[6],
    b = m[1] - x * m[7],
    c = m[3] - y * m[6],
    d = m[4] - y * m[7];
  const u = x - m[2],
    v = y - m[5],
    det = a * d - b * c;
  return [(u * d - b * v) / det, (a * v - u * c) / det];
}
function rotatePoint(p, turns) {
  for (let i = 0; i < turns; i++) p = [1 - p[1], p[0]];
  return p;
}
export function remapFaces(faces, previous, next) {
  const oldMap = homography(previous.corners),
    newMap = homography(next.corners);
  return faces.flatMap((f) => {
    const { x, y, width, height } = f.box;
    const corners = [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height],
    ].map((p) =>
      rotatePoint(
        unproject(
          newMap,
          project(oldMap, rotatePoint(p, (4 - previous.turns) % 4)),
        ),
        next.turns,
      ),
    );
    const xs = corners.map((p) => p[0]),
      ys = corners.map((p) => p[1]);
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...ys),
      bottom = Math.max(...ys);
    const w = clamp(right, 0, 1) - clamp(left, 0, 1),
      h = clamp(bottom, 0, 1) - clamp(top, 0, 1);
    if (w * h <= 0 || w * h < (right - left) * (bottom - top) * 0.55) return [];
    return [
      {
        ...f,
        box: { x: clamp(left, 0, 1), y: clamp(top, 0, 1), width: w, height: h },
      },
    ];
  });
}
function printSize(pts) {
  const [a, b, c, d] = pts;
  return [
    Math.max(2, Math.round(Math.max(distance(a, b), distance(d, c)))),
    Math.max(2, Math.round(Math.max(distance(a, d), distance(b, c)))),
  ];
}
const cornerPixels = (corners, width, height) =>
  corners.map(([x, y]) => [x * (width - 1), y * (height - 1)]);
async function flattenPrint(bitmap, corners) {
  if (!validQuad(corners))
    throw new Error("Move the corners so they outline a print.");
  const pts = cornerPixels(corners, bitmap.width, bitmap.height);
  const cropped = hasCrop(corners);
  let warped = bitmap;
  if (cropped) {
    const [w, h] = printSize(pts);
    // Read and resample in strips to keep the output allocation bounded on mobile.
    const source = scaled(bitmap, Math.max(bitmap.width, bitmap.height));
    const sw = source.width,
      sh = source.height;
    const rgba = source.getContext("2d").getImageData(0, 0, sw, sh).data;
    source.width = 1;
    source.height = 1;
    warped = canvas(w, h);
    const dest = warped.getContext("2d"),
      m = homography(pts);
    for (let start = 0; start < h; start += 96) {
      const rows = Math.min(96, h - start),
        out = dest.createImageData(w, rows);
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < w; x++) {
          const u = x / (w - 1),
            v = (start + y) / (h - 1),
            den = m[6] * u + m[7] * v + 1;
          const sx = clamp((m[0] * u + m[1] * v + m[2]) / den, 0, sw - 1),
            sy = clamp((m[3] * u + m[4] * v + m[5]) / den, 0, sh - 1);
          const ix = Math.min(sw - 2, Math.floor(sx)),
            iy = Math.min(sh - 2, Math.floor(sy)),
            fx = sx - ix,
            fy = sy - iy;
          const p = (iy * sw + ix) * 4,
            q = (y * w + x) * 4;
          for (let k = 0; k < 3; k++)
            out.data[q + k] =
              (rgba[p + k] * (1 - fx) + rgba[p + 4 + k] * fx) * (1 - fy) +
              (rgba[p + 4 * sw + k] * (1 - fx) +
                rgba[p + 4 * sw + 4 + k] * fx) *
                fy;
          out.data[q + 3] = 255;
        }
      dest.putImageData(out, 0, start);
      if (start % 384 === 0)
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  return warped;
}
function turnPrint(warped, turns, legacyEnhance = false) {
  const odd = turns % 2,
    output = canvas(
      odd ? warped.height : warped.width,
      odd ? warped.width : warped.height,
    );
  const ctx = output.getContext("2d");
  ctx.translate(output.width / 2, output.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  if (legacyEnhance) ctx.filter = colorFilter(warped);
  ctx.drawImage(warped, -warped.width / 2, -warped.height / 2);
  return output;
}
// Cap the working bitmap for very large Pixel captures; the original file always stays untouched.
function workingSide(width, height) {
  return width * height > 16000000
    ? Math.floor(
        Math.max(width, height) * Math.sqrt(15800000 / (width * height)),
      )
    : 0;
}
// The size renderScan gives a scan, without rendering it.
export function scanSize(width, height, corners, turns) {
  const side = workingSide(width, height);
  if (side) {
    const ratio = side / Math.max(width, height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }
  const [w, h] = hasCrop(corners)
    ? printSize(cornerPixels(corners, width, height))
    : [width, height];
  return turns % 2 ? { width: h, height: w } : { width: w, height: h };
}
export async function renderScan(bitmap, edit, compare = false) {
  const maxSide = workingSide(bitmap.width, bitmap.height);
  if (maxSide) {
    const working = scaled(bitmap, maxSide);
    try {
      return await renderScan(working, edit, compare);
    } finally {
      working.width = working.height = 1;
    }
  }
  const {output, before} = await developScan(bitmap, edit, compare);
  const natural = before ? await toJpeg(before, 0.93) : null;
  const thumb = scaled(output, 1024);
  const hashSample = scaled(thumb, 36);
  const dHash = dHashFromRgba(
    hashSample.getContext("2d").getImageData(0, 0, hashSample.width, hashSample.height).data,
    hashSample.width,
    hashSample.height,
  );
  const result = {
    scan: await toJpeg(output),
    thumb: await toJpeg(thumb, 0.93),
    natural,
    dHash,
    width: output.width,
    height: output.height,
  };
  output.width = 1;
  output.height = 1;
  return result;
}

// Use the same edits for review and save. The live panel requests only the
// preset so its sliders can reuse those pixels without redoing the crop.
export async function developScan(bitmap, edit, compare = false) {
  const warped = await flattenPrint(bitmap, edit.corners);
  const output = turnPrint(warped, edit.turns, edit.enhance === true);
  if (warped !== bitmap) {
    warped.width = 1;
    warped.height = 1;
  }
  const before = compare ? scaled(output, 1024) : null;
  if (edit.enhance === "light") await lightEnhance(output);
  if (edit.enhance === "restore") {
    const { restoreFadedColors } = await import("./restore-colors.js");
    await restoreFadedColors(output);
  }
  if (edit.enhance === "color-negative" || edit.enhance === "bw-negative") {
    const { invertNegativeFilm } = await import("./negative-film.js");
    await invertNegativeFilm(output, edit.enhance);
  }
  if (hasAdjustments(edit.adjustments)) {
    await processStrips(output, (data, width, height) =>
      adjustPixels(data, width, height, edit.adjustments));
  }
  return {output, before};
}
