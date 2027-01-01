import { canAutoCrop, developScan, fullFrame, scaled } from "./imaging.js";

// Prints photographed the same way up share a capture shape and a print shape.
export function layoutOf({ small, corners }) {
  const [a, b, c, d] = canAutoCrop(corners) ? corners : fullFrame;
  const side = (p, q) =>
    Math.hypot((q[0] - p[0]) * small.width, (q[1] - p[1]) * small.height);
  const wide = side(a, b) + side(d, c) > side(a, d) + side(b, c);
  return (
    (small.width > small.height ? "wide" : "tall") + (wide ? "-wide" : "-tall")
  );
}

// Faces decide first. Without a clear face, repeat the turn saved for the last
// print that was photographed the same way.
export function chooseTurn(byFace, layout, last) {
  if (byFace !== null) return { turns: byFace, turnedBy: "face" };
  if (last?.layout === layout) return { turns: last.turns, turnedBy: "last" };
  return { turns: 0, turnedBy: "" };
}

async function turnByFace(image) {
  try {
    const path = "/models/faces.js";
    const { uprightTurns } = await import(/* @vite-ignore */ path);
    return await uprightTurns(image);
  } catch {
    // Rotation is a convenience. Review still offers the Rotate button.
    return null;
  }
}

// Load the model while the phone is pairing so the first print is not delayed.
export function warmUpright() {
  const blank = document.createElement("canvas");
  blank.width = blank.height = 64;
  return turnByFace(blank);
}

export async function turnUpright(print, last) {
  const { output } = await developScan(print.small, {
    corners: canAutoCrop(print.corners) ? print.corners : fullFrame,
    turns: 0,
    enhance: "natural",
  });
  const sample = scaled(output, 800);
  if (output !== print.small) output.width = output.height = 1;
  const byFace = await turnByFace(sample);
  sample.width = sample.height = 1;
  return { ...print, ...chooseTurn(byFace, layoutOf(print), last) };
}
