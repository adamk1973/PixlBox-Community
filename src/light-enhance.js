import { blurMono16 } from "glur";

// Work on luminance so edges gain definition without adding color to grain.
export function enhancePixels(data, width, height) {
  const soft = new Uint16Array(width * height);
  const luminance = (i) => 54 * data[i] + 183 * data[i + 1] + 19 * data[i + 2];
  for (let p = 0; p < soft.length; p++) soft[p] = luminance(4 * p);
  blurMono16(soft, width, height, 1.8);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - 2) * width,
      bottom = Math.min(height - 1, y + 2) * width;
    for (let x = 0; x < width; x++) {
      const p = y * width + x,
        i = p * 4,
        level = luminance(i) / 256;
      const diff = level - soft[p] / 256;
      const gradient =
        Math.abs(soft[top + x] - soft[bottom + x]) +
        Math.abs(
          soft[y * width + Math.min(width - 1, x + 2)] -
            soft[y * width + Math.max(0, x - 2)],
        );
      const edge = Math.min(1, gradient / (256 * 14));
      const detail =
        Math.sign(diff) *
        Math.min(9, 0.75 * Math.max(0, Math.abs(diff) - 2.5)) *
        edge;
      const midtone = (level - 128) / 128;
      const contrast = 13 * midtone * (1 - midtone * midtone);
      const delta = detail + contrast;
      const min = Math.min(data[i], data[i + 1], data[i + 2]),
        max = Math.max(data[i], data[i + 1], data[i + 2]);
      const headroom = delta > 0 ? 255 - max : min;
      const change = delta * Math.min(1, headroom / 32);
      for (let c = 0; c < 3; c++) data[i + c] += change;
    }
  }
}

export function lightEnhance(canvas) {
  return processStrips(canvas, enhancePixels);
}

export async function processStrips(canvas, apply) {
  const { width, height } = canvas,
    ctx = canvas.getContext("2d");
  const halo = 16,
    stride = width * 4;
  let previousRows;
  for (let y = 0; y < height; y += 192) {
    const top = Math.min(halo, y),
      rows = Math.min(192, height - y);
    const bottom = Math.min(halo, height - y - rows);
    const block = ctx.getImageData(0, y - top, width, top + rows + bottom);
    // The next strip needs unedited neighbors on both sides of its boundary.
    if (previousRows) block.data.set(previousRows);
    if (bottom)
      previousRows = block.data.slice(
        (top + rows - halo) * stride,
        (top + rows) * stride,
      );
    apply(block.data, width, block.height);
    ctx.putImageData(block, 0, y - top, 0, top, width, rows);
    if (bottom) await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
