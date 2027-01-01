import { checkPhotoFile, decode, detectPrint, scaled } from "./imaging.js";
// A saved edit keeps the same address, so name the version or the browser may
// show the earlier picture. The original never changes.
export const photoPath = (print, kind) =>
  "/api/prints/" +
  print.id +
  "/" +
  kind +
  (kind === "original" ? "" : "?v=" + print.version);
export function saveFile(file, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
// Browsers only say "Failed to fetch" when the server is not there.
function notRunning(error) {
  if (error.name === "AbortError") throw error;
  throw Object.assign(
    new Error(
      "PixlBox isn’t running. Start it again, then retry. Keep this page open.",
    ),
    { offline: true },
  );
}
export const request = (url, options) => fetch(url, options).catch(notRunning);
export const readReply = (response) => response.json().catch(notRunning);
export async function api(path, body) {
  const response = await request(
    "/api/" + path,
    body ? { method: "POST", headers: { "X-PixlBox": "1" }, body } : undefined,
  );
  const data = await readReply(response);
  if (!response.ok)
    throw Object.assign(
      new Error(data.error || "Could not reach the archive."),
      { status: response.status, upgrading: data.upgrading },
    );
  return data;
}
export async function openImage(file) {
  checkPhotoFile(file);
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Choose a JPEG, PNG or WebP file.");
  const bitmap = await decode(file);
  if (
    Math.min(bitmap.width, bitmap.height) < 2 ||
    bitmap.width * bitmap.height > 64000000
  ) {
    bitmap.close();
    throw new Error("Choose a photograph up to 64 megapixels.");
  }
  return bitmap;
}
export async function preparePrint(file, name, date) {
  const bitmap = await openImage(file);
  try {
    const small = scaled(bitmap, 1400);
    return {
      id: crypto.randomUUID(),
      file,
      small,
      width: bitmap.width,
      height: bitmap.height,
      corners: detectPrint(small),
      title: name || file.name.replace(/\.[^.]+$/, "").slice(0, 160),
      taken: date,
    };
  } finally {
    bitmap.close();
  }
}
