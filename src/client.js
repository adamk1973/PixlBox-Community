import { checkPhotoFile, decode } from "./imaging.js";
export async function api(path, body) {
  const response = await fetch(
    "/api/" + path,
    body ? { method: "POST", headers: { "X-PixlBox": "1" }, body } : undefined,
  );
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "Could not reach the archive.");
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
