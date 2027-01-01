import { DatabaseSync, backup } from "node:sqlite";
import { createReadStream, constants } from "node:fs";
import { copyFile, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { snapshotPrefix } from "./storage.js";

async function digest(file) {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}

export async function snapshot(source, destination) {
  if (!destination) throw new Error("Choose a private backup directory.");
  const temp = await mkdtemp(join(source, snapshotPrefix));
  try {
    const file = join(temp, "pixlbox.sqlite");
    const db = new DatabaseSync(join(source, "pixlbox.sqlite"), {
      readOnly: true,
    });
    try {
      db.prepare("SELECT id FROM prints LIMIT 1").get();
      await backup(db, file);
    } finally {
      db.close();
    }
    const copy = new DatabaseSync(file, { readOnly: true });
    try {
      if (copy.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
        throw new Error("The backup failed the SQLite integrity check.");
    } finally {
      copy.close();
    }
    await mkdir(destination, { recursive: true, mode: 0o700 });
    const folder = await mkdtemp(
      join(
        destination,
        "PixlBox-" + new Date().toISOString().slice(0, 10) + "-",
      ),
    );
    const partial = join(folder, "pixlbox.partial");
    const output = join(folder, "pixlbox.sqlite");
    await copyFile(file, partial, constants.COPYFILE_EXCL);
    if ((await digest(file)) !== (await digest(partial)))
      throw new Error("The copy did not verify.");
    await rename(partial, output);
    return output;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const result = await snapshot(
    process.env.PIXLBOX_DATA || "./data",
    process.argv[2],
  );
  console.log("Verified backup saved to " + result);
}
