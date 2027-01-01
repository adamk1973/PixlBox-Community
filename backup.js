import { DatabaseSync, backup } from "node:sqlite";
import { createReadStream, constants } from "node:fs";
import {
  copyFile,
  mkdir,
  mkdtemp,
  rename,
  rm,
  stat,
  statfs,
} from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";
import { createHash } from "node:crypto";
import { snapshotPrefix } from "./storage.js";

async function digest(file) {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}

async function freeOn(folder) {
  const { bavail, blocks, bsize } = await statfs(folder);
  // Some network drives report no size at all.
  return blocks ? bavail * bsize : Infinity;
}
export async function requireSpace(folder, bytes, purpose, free = freeOn) {
  if ((await free(folder)) >= bytes * 1.02 + 1e7) return;
  const size = (bytes / 1e9 + 0.1).toFixed(1);
  throw Object.assign(
    new Error(
      `PixlBox needs ${size} GB free on the drive with ${purpose}. Nothing was changed. Free up space there and try again.`,
    ),
    { status: 507 },
  );
}

export async function snapshot(source, destination, free) {
  if (!destination) throw new Error("Choose a private backup directory.");
  const live = join(source, "pixlbox.sqlite");
  const { size, dev } = await stat(live).catch(() => {
    throw new Error("There is no PixlBox archive in " + source + ".");
  });
  await mkdir(destination, { recursive: true, mode: 0o700 });
  const path = relative(source, destination);
  const inside = !path.startsWith("..") && !isAbsolute(path);
  const shared = inside || (await stat(destination)).dev === dev;
  // A copy for another folder is written twice, so its bytes can be compared.
  await requireSpace(
    source,
    size * (shared && !inside ? 2 : 1),
    "your archive to make this copy",
    free,
  );
  if (!shared)
    await requireSpace(destination, size, "your backup folder", free);
  const temp = await mkdtemp(join(source, snapshotPrefix));
  let folder;
  try {
    const file = join(temp, "pixlbox.sqlite");
    const db = new DatabaseSync(live, { readOnly: true });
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
    folder = await mkdtemp(
      join(
        destination,
        "PixlBox-" + new Date().toISOString().slice(0, 10) + "-",
      ),
    );
    const output = join(folder, "pixlbox.sqlite");
    // Within the data folder, move the checked file instead of needing room
    // for a third copy. A linked folder on another drive falls through.
    const moved =
      inside &&
      (await rename(file, output).then(
        () => true,
        () => false,
      ));
    if (!moved) {
      const partial = join(folder, "pixlbox.partial");
      await copyFile(file, partial, constants.COPYFILE_EXCL);
      if ((await digest(file)) !== (await digest(partial)))
        throw new Error("The copy did not verify.");
      await rename(partial, output);
    }
    return output;
  } catch (error) {
    if (folder) await rm(folder, { recursive: true, force: true });
    throw error;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  try {
    const result = await snapshot(
      process.env.PIXLBOX_DATA || "./data",
      process.argv[2],
    );
    console.log("Verified backup saved to " + result);
  } catch (error) {
    console.error("No backup was made. " + error.message);
    process.exitCode = 1;
  }
}
