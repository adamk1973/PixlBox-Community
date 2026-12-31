import { lightEnhance } from "./light-enhance.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const luma = (r, g, b) => (54 * r + 183 * g + 19 * b + 128) >> 8;

function percentileBounds(hist, count, lowFraction = 0.008, highFraction = 0.008) {
  const lowTarget = Math.floor(count * lowFraction);
  const highTarget = Math.floor(count * highFraction);
  let lo = 0, hi = 255;
  for (let total = 0; lo < 255 && total + hist[lo] <= lowTarget; lo++) total += hist[lo];
  for (let total = 0; hi > lo && total + hist[hi] <= highTarget; hi--) total += hist[hi];
  return [lo, hi];
}

// Invert B&W or orange-masked C-41 color negatives into balanced positive scans.
export function makeNegativeInverter(sample, mode = "color-negative") {
  const { data } = sample;
  const bw = mode === "bw-negative";
  const channels = Array.from({ length: bw ? 1 : 3 }, () => new Uint32Array(256));
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    if (bw) channels[0][luma(data[i], data[i + 1], data[i + 2])]++;
    else for (let c = 0; c < 3; c++) channels[c][data[i + c]]++;
    count++;
  }
  if (!count) return null;

  if (bw) {
    const [lo, hi] = percentileBounds(channels[0], count, 0.008, 0.008);
    const span = Math.max(16, hi - lo);
    const table = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      const norm = clamp((hi - v) / span, 0, 1);
      table[v] = Math.round(255 * norm ** 0.92);
    }
    return (pixels) => {
      for (let i = 0; i < pixels.length; i += 4) {
        if (!pixels[i + 3]) continue;
        const out = table[luma(pixels[i], pixels[i + 1], pixels[i + 2])];
        pixels[i] = pixels[i + 1] = pixels[i + 2] = out;
      }
    };
  }

  // Estimate per-channel film base (bright orange clear mask) and dense highlight floor.
  const means = [];
  const tables = channels.map((hist, c) => {
    const [dense, base] = percentileBounds(hist, count, 0.008, 0.008);
    const safeBase = Math.max(32, base);
    const minRatio = clamp(dense / safeBase, 0.02, 0.92);
    const maxDensity = -Math.log(minRatio);
    const table = new Uint8ClampedArray(256);
    let sum = 0;
    for (let v = 0; v < 256; v++) {
      const ratio = clamp(v / safeBase, minRatio, 1);
      const density = maxDensity > 0.05 ? clamp(-Math.log(ratio) / maxDensity, 0, 1) : clamp((safeBase - v) / Math.max(16, safeBase - dense), 0, 1);
      table[v] = Math.round(255 * density ** 0.94);
      sum += hist[v] * table[v];
    }
    means[c] = sum / count;
    return table;
  });

  const gray = (means[0] + means[1] + means[2]) / 3;
  tables.forEach((table, c) => {
    const balance = clamp(0.35 * (gray / Math.max(1, means[c]) - 1), -0.22, 0.22);
    for (let i = 0; i < 256; i++) {
      const v = table[i];
      table[i] = v + balance * v * (1 - (v / 255) ** 3);
    }
  });

  return (pixels) => {
    for (let i = 0; i < pixels.length; i += 4) {
      if (!pixels[i + 3]) continue;
      pixels[i] = tables[0][pixels[i]];
      pixels[i + 1] = tables[1][pixels[i + 1]];
      pixels[i + 2] = tables[2][pixels[i + 2]];
    }
  };
}

export async function invertNegativeFilm(canvas, mode = "color-negative") {
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d");
  const scale = Math.min(1, 640 / Math.max(width, height));
  let sample = canvas;
  if (scale < 1) {
    sample = canvas.ownerDocument.createElement("canvas");
    sample.width = Math.max(1, Math.round(width * scale));
    sample.height = Math.max(1, Math.round(height * scale));
    sample.getContext("2d").drawImage(canvas, 0, 0, sample.width, sample.height);
  }
  const invert = makeNegativeInverter(
    sample.getContext("2d").getImageData(0, 0, sample.width, sample.height),
    mode,
  );
  if (!invert) return;
  const rows = Math.max(1, Math.min(128, Math.floor(300000 / width)));
  for (let y = 0; y < height; y += rows) {
    const block = ctx.getImageData(0, y, width, Math.min(rows, height - y));
    invert(block.data);
    ctx.putImageData(block, 0, y);
    if (y + rows < height) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await lightEnhance(canvas);
}
