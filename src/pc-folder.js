// Shared by the Community and Cloud editions. Only fixed directory names and
// numbered, Windows-safe leaf names go on disk. Never open an existing export.
export function photoName(index, title) {
  const safe = Array.from(
    (title || "")
      .replace(/[\x00-\x1f<>:"/\\|?*]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  )
    .slice(0, 54)
    .join("")
    .replace(/[ .]+$/g, "");
  return String(index + 1).padStart(4, "0") + " - " + (safe || "Photo");
}
export function extension(file) {
  const ext = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/heic": "heic",
    "image/heif": "heif",
    "image/bmp": "bmp",
    "image/tiff": "tif",
    "image/gif": "gif",
    "image/avif": "avif",
  }[file.type];
  if (!ext || !file.size)
    throw new Error(
      "A photo could not be read. Check the source photo and try again.",
    );
  return ext;
}
export const folderName = () =>
  "PixlBox " +
  new Date().toISOString().slice(0, 10) +
  " - " +
  crypto.randomUUID().slice(0, 8);

async function digest(blob) {
  return new Uint8Array(
    await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
  );
}
export async function newFolder(parent) {
  const name = folderName();
  const folder = await parent.getDirectoryHandle(name, { create: true });
  for await (const _ of folder.keys())
    throw new Error(
      "The destination already contains files. Please try again.",
    );
  const checks = [];
  async function verify(dir, leaf, expected) {
    const target = dir ? await folder.getDirectoryHandle(dir) : folder;
    const file = await (await target.getFileHandle(leaf)).getFile();
    const actual = await digest(file);
    if (!actual.every((byte, i) => byte === expected[i]))
      throw new Error(
        "A saved file differs from the source. Check your drive and retry.",
      );
  }
  async function save(dir, leaf, data) {
    const target = dir
      ? await folder.getDirectoryHandle(dir, { create: true })
      : folder;
    const handle = await target.getFileHandle(leaf, { create: true });
    const expected = await digest(data);
    const writer = await handle.createWritable();
    try {
      await writer.write(data);
      await writer.close();
    } catch (e) {
      await writer.abort().catch(() => {});
      throw e;
    }
    await verify(dir, leaf, expected);
    checks.push([dir, leaf, expected]);
  }
  return {
    folder,
    name,
    save,
    async recheck() {
      for (const check of checks) await verify(...check);
    },
  };
}
