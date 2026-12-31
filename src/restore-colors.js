import { lightEnhance } from "./light-enhance.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const luma = (r, g, b) => (54 * r + 183 * g + 19 * b + 128) >> 8;

// Measure color and local contrast once per print, so adjacent processing strips agree.
export function makeColorRestorer(sample, width, height) {
  const { data } = sample;
  const channels = Array.from({ length: 3 }, () => new Uint32Array(256));
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    for (let c = 0; c < 3; c++) channels[c][data[i + c]]++;
    count++;
  }
  if (!count) return null;
  const tail = Math.floor(count * 0.003);
  const means = [], confidence = [];
  const levels = channels.map((hist, c) => {
    let lo = 0, hi = 255;
    for (let total = 0; lo < 255 && total + hist[lo] <= tail; lo++) total += hist[lo];
    for (let total = 0; hi > 0 && total + hist[hi] <= tail; hi--) total += hist[hi];
    const span = hi - lo;
    // A nearly flat channel has too little information to infer black and white points.
    const weight = clamp((span - 12) / 40, 0, 1);
    const gain = Math.min(3, 255 / Math.max(span, 1));
    const offset = (255 - span * gain) / 2 - lo * gain;
    const table = new Uint8ClampedArray(256);
    let total = 0;
    for (let v = 0; v < 256; v++) {
      table[v] = v + weight * (gain * v + offset - v);
      total += hist[v] * table[v];
    }
    means[c] = total / count;
    confidence[c] = weight;
    return table;
  });
  if (!confidence.some(Boolean)) return null;
  const gray = (means[0] + means[1] + means[2]) / 3;
  levels.forEach((table, c) => {
    const balance = clamp(0.3 * (gray / Math.max(1, means[c]) - 1), -0.17, 0.17) * confidence[c];
    for (let i = 0; i < 256; i++) {
      const v = table[i];
      table[i] = v + balance * v * (1 - (v / 255) ** 4);
    }
  });

  const cols = clamp(Math.floor(sample.width / 32), 1, 8);
  const rows = clamp(Math.floor(sample.height / 32), 1, 8);
  const hist = new Uint32Array(cols * rows * 256);
  const counts = new Uint32Array(cols * rows);
  for (let y = 0; y < sample.height; y++) {
    const row = Math.floor(y * rows / sample.height);
    for (let x = 0; x < sample.width; x++) {
      const i = (y * sample.width + x) * 4;
      if (!data[i + 3]) continue;
      const tile = row * cols + Math.floor(x * cols / sample.width);
      const value = luma(levels[0][data[i]], levels[1][data[i + 1]], levels[2][data[i + 2]]);
      hist[tile * 256 + value]++;
      counts[tile]++;
    }
  }
  const shifts = new Int8Array(hist.length);
  for (let tile = 0; tile < counts.length; tile++) {
    const pixels = counts[tile], start = tile * 256;
    if (pixels < 32) continue;
    const limit = Math.max(1, Math.round(1.8 * pixels / 256));
    let excess = 0;
    for (let v = 0; v < 256; v++) {
      const bin = start + v;
      excess += Math.max(0, hist[bin] - limit);
      hist[bin] = Math.min(hist[bin], limit);
    }
    let sum = 0;
    for (let v = 0; v < 256; v++) {
      sum += hist[start + v] + excess / 256;
      const adjustment = clamp(0.6 * (255 * sum / pixels - v), -18, 18);
      shifts[start + v] = Math.round(adjustment * Math.min(1, v / 18, (255 - v) / 18));
    }
  }
  const left = new Uint16Array(width), right = new Uint16Array(width);
  const mixX = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const pos = clamp((x + 0.5) * cols / width - 0.5, 0, cols - 1);
    left[x] = Math.floor(pos) * 256;
    right[x] = Math.min(cols - 1, Math.floor(pos) + 1) * 256;
    mixX[x] = pos - Math.floor(pos);
  }
  return (pixels, firstRow = 0) => {
    for (let i = 0, y = firstRow; i < pixels.length; y++) {
      const pos = clamp((y + 0.5) * rows / height - 0.5, 0, rows - 1);
      const top = Math.floor(pos) * cols * 256;
      const bottom = Math.min(rows - 1, Math.floor(pos) + 1) * cols * 256;
      const mixY = pos - Math.floor(pos);
      for (let x = 0; x < width; x++, i += 4) {
        if (!pixels[i + 3]) continue;
        const r = levels[0][pixels[i]], g = levels[1][pixels[i + 1]], b = levels[2][pixels[i + 2]];
        const value = luma(r, g, b), lx = left[x] + value, rx = right[x] + value;
        const upper = shifts[top + lx] + mixX[x] * (shifts[top + rx] - shifts[top + lx]);
        const lower = shifts[bottom + lx] + mixX[x] * (shifts[bottom + rx] - shifts[bottom + lx]);
        const delta = clamp(upper + mixY * (lower - upper), -Math.min(r, g, b), 255 - Math.max(r, g, b));
        pixels[i] = r + delta + 0.12 * (r - value);
        pixels[i + 1] = g + delta + 0.12 * (g - value);
        pixels[i + 2] = b + delta + 0.12 * (b - value);
      }
    }
  };
}

export async function restoreFadedColors(canvas) {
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
  const restore = makeColorRestorer(
    sample.getContext("2d").getImageData(0, 0, sample.width, sample.height), width, height,
  );
  if (!restore) return;
  const rows = Math.max(1, Math.min(128, Math.floor(300000 / width)));
  for (let y = 0; y < height; y += rows) {
    const block = ctx.getImageData(0, y, width, Math.min(rows, height - y));
    restore(block.data, y);
    ctx.putImageData(block, 0, y);
    if (y + rows < height) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await lightEnhance(canvas);
}
