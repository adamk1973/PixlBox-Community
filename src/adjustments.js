import { blurMono16 } from "glur";

export const controls = [
  ["brightness", "Brightness"],
  ["contrast", "Contrast"],
  ["shadows", "Shadows"],
  ["highlights", "Highlights"],
  ["saturation", "Saturation"],
  ["warmth", "Warmth"],
  ["sharpness", "Sharpness", 0],
];

export const hasAdjustments = (values) =>
  controls.some(([key]) => !!values?.[key]);
export const sameAdjustments = (a, b) =>
  controls.every(([key]) => (a?.[key] || 0) === (b?.[key] || 0));

// Always work from the preset pixels. Moving a slider back to zero must be
// lossless, even when an earlier setting clipped the highlights.
export function adjustPixels(data, width, height, values) {
  if (!hasAdjustments(values)) return;
  const {
    brightness = 0,
    contrast = 0,
    shadows = 0,
    highlights = 0,
    saturation = 0,
    warmth = 0,
    sharpness = 0,
  } = values;
  const luma = (i) => 54 * data[i] + 183 * data[i + 1] + 19 * data[i + 2];
  let soft;
  if (sharpness) {
    soft = new Uint16Array(width * height);
    for (let p = 0; p < soft.length; p++) soft[p] = luma(p * 4);
    blurMono16(soft, width, height, 1.35);
  }
  const color = 1 + saturation / 100;
  const gain = 1 + contrast / 125;
  for (let i = 0; i < data.length; i += 4) {
    const y = luma(i) / 256;
    const t = y / 255;
    const detail = soft
      ? Math.max(-24, Math.min(24, y - soft[i / 4] / 256))
      : 0;
    const balanced = y + 0.72 * (shadows * (1 - t) ** 3 + highlights * t ** 3);
    const tone =
      (balanced - 128) * gain +
      128 +
      brightness * 0.64 +
      (detail * sharpness) / 65;
    const tint = warmth * 1.28 * t * (1 - t);
    data[i] = tone + (data[i] - y) * color + tint;
    data[i + 1] = tone + (data[i + 1] - y) * color;
    data[i + 2] = tone + (data[i + 2] - y) * color - tint;
  }
}
