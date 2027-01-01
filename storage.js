import { DatabaseSync } from "node:sqlite";
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  statfsSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { Worker } from "node:worker_threads";

// Photos live apart from titles, dates and names. SQLite stores a large value
// as a chain of pages, so keeping both in one row made every listing read past
// the full-size images.
export const kinds = ["original", "scan", "thumb", "back"];
export const printsTable =
  "CREATE TABLE prints (id TEXT PRIMARY KEY, title TEXT NOT NULL, taken TEXT NOT NULL, notes TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, removed INTEGER NOT NULL DEFAULT 0, faces TEXT NOT NULL DEFAULT '[]', importHash TEXT) STRICT";
export const photosTable =
  "CREATE TABLE photos (print TEXT NOT NULL, kind TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY (print, kind)) STRICT";
export const hashIndex =
  "CREATE UNIQUE INDEX bulk_original ON prints(importHash)";
const format = 2;

const fail = (message) => Object.assign(new Error(message), { status: 503 });
export const names = (directory) => ({
  live: join(directory, "pixlbox.sqlite"),
  building: join(directory, "pixlbox.upgrade.sqlite"),
  built: join(directory, "pixlbox.upgraded.sqlite"),
});
// Wait out another program's short lock instead of failing at once.
export const connect = (file, options) =>
  new DatabaseSync(file, { timeout: 3000, ...options });
export function discard(file) {
  for (const suffix of ["", "-journal"]) rmSync(file + suffix, { force: true });
}

export function create(file) {
  const db = connect(file);
  // Incremental mode only works when set before the first table. It lets Empty
  // Trash return space in small steps instead of rewriting the whole archive.
  db.exec("PRAGMA auto_vacuum=INCREMENTAL");
  db.exec(
    `BEGIN; ${printsTable}; ${photosTable}; ${hashIndex}; PRAGMA user_version=${format}; COMMIT`,
  );
  return db;
}

export function printWriter(db, conflict = "") {
  const print = db.prepare(
    "INSERT INTO prints(id,title,taken,notes,version,removed,faces,importHash) VALUES(?,?,?,?,?,?,?,?) " +
      conflict,
  );
  const photo = db.prepare(
    "INSERT INTO photos(print,kind,bytes) VALUES(?,?,?)",
  );
  return (row) => {
    const { changes } = print.run(
      row.id,
      row.title,
      row.taken,
      row.notes,
      row.version ?? 1,
      row.removed ?? 0,
      row.faces ?? "[]",
      row.importHash ?? null,
    );
    if (changes)
      for (const kind of kinds)
        if (row[kind]) photo.run(row.id, kind, row[kind]);
    return changes;
  };
}

// Try a real write. Windows folder permissions do not show in file modes.
export function requireWritable(directory) {
  const { live } = names(directory);
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    rmdirSync(mkdtempSync(join(directory, snapshotPrefix)));
    if (existsSync(live)) closeSync(openSync(live, "r+"));
  } catch (error) {
    throw fail(
      `PixlBox could not start because it cannot write to its data folder ${resolve(directory)} (${error.code}).`,
    );
  }
}

// Holds an SQLite lock on an empty file for as long as this process lives. The
// system drops it when a process dies, so an old one never blocks a start.
export function lockArchive(directory) {
  const lock = connect(join(directory, "pixlbox.lock"), { timeout: 2000 });
  try {
    lock.exec("PRAGMA journal_mode=MEMORY; BEGIN EXCLUSIVE");
    return lock;
  } catch (error) {
    lock.close();
    throw fail(
      error.errcode === 5
        ? `PixlBox could not start because another copy is using the archive in ${resolve(directory)}, or is still closing. Use that copy, or quit it and try again in a moment.`
        : `PixlBox could not start because it cannot lock its data folder ${resolve(directory)} (${error.message}).`,
    );
  }
}

// Long work on a large archive runs in worker.js, so the page keeps answering.
export function inWorker(job, options, progress) {
  return new Promise((done, failed) => {
    const worker = new Worker(new URL("./worker.js", import.meta.url), {
      execArgv: [],
      workerData: { job, options },
    });
    worker.on("message", (message) => {
      if (message.progress) progress?.(message.progress);
      else if (message.error)
        failed(Object.assign(new Error(message.error.message), message.error));
      else done(message.result);
    });
    worker.on("error", failed);
    worker.on("exit", () => failed(new Error("The worker stopped.")));
  });
}

// Returns an open archive, or an upgrade to run first for the single-table
// files written by earlier versions.
export function openStorage(directory) {
  const { live, building, built } = names(directory);
  discard(building);
  if (existsSync(built)) {
    // A crash can only land between the renames in swap().
    if (existsSync(live)) discard(built);
    else renameSync(built, live);
  }
  if (!existsSync(live)) return { db: prepare(create(live)) };
  const db = connect(live);
  const columns = db
    .prepare("PRAGMA table_info(prints)")
    .all()
    .map((c) => c.name);
  const saved = db.prepare("PRAGMA user_version").get().user_version;
  if (saved > format) {
    db.close();
    throw fail(
      "This archive was saved by a newer PixlBox. Update PixlBox to open it.",
    );
  }
  if (columns.includes("original")) return upgrade(directory, db, columns);
  if (!columns.length) {
    db.close();
    if (statSync(live).size)
      throw fail("The archive file is not a PixlBox archive.");
    discard(live);
    return { db: prepare(create(live)) };
  }
  return { db: prepare(db) };
}

export function openLive(directory) {
  const { live } = names(directory);
  // SQLite would start an empty archive in place of a missing one.
  if (!existsSync(live)) throw new Error("The archive file is missing.");
  return prepare(connect(live));
}

function prepare(db) {
  // Overwrite deleted photos instead of leaving them readable in free space.
  db.exec("PRAGMA secure_delete=ON");
  return db;
}

// Windows can hold a new file for a moment while it is scanned for viruses.
function move(from, to) {
  for (let tries = 0; ; tries++)
    try {
      return renameSync(from, to);
    } catch (error) {
      if (tries === 20 || !["EBUSY", "EPERM", "EACCES"].includes(error.code))
        throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
}

// The earlier archive is kept by moving it, which only works on one drive.
export function restorePoints(directory) {
  const points = join(directory, "Restore points");
  mkdirSync(points, { recursive: true, mode: 0o700 });
  const probe = mkdtempSync(join(directory, snapshotPrefix));
  const moved = join(points, basename(probe));
  try {
    renameSync(probe, moved);
    rmdirSync(moved);
  } catch (error) {
    rmSync(probe, { recursive: true, force: true });
    if (error.code !== "EXDEV") throw error;
    throw fail(
      `The Restore points folder in ${resolve(directory)} is on another drive, so PixlBox cannot move your earlier archive there. Nothing was changed. Put a normal folder in its place, then try again.`,
    );
  }
  return points;
}

// Puts a finished new file in place of a closed archive and keeps the earlier
// one whole. Stopping before the second rename leaves the earlier archive live.
// Stopping after it leaves no live file, and openStorage finishes the move.
export function swap(directory, reason) {
  const { live, building, built } = names(directory);
  const points = restorePoints(directory);
  const inUse = fail(
    "Another program is using the archive file. Nothing was changed. Close it, then try again.",
  );
  // SQLite would replay a leftover journal into the new file.
  for (const suffix of ["-journal", "-wal"])
    if (statSync(live + suffix, { throwIfNoEntry: false })?.size) throw inUse;
  const folder = mkdtempSync(
    join(points, `${reason} ${new Date().toISOString().slice(0, 10)}-`),
  );
  const kept = join(folder, "pixlbox.sqlite");
  const undo = () => {
    discard(built);
    rmdirSync(folder);
  };
  move(building, built);
  try {
    move(live, kept);
  } catch (error) {
    undo();
    throw Object.assign(inUse, { cause: error });
  }
  try {
    move(built, live);
  } catch (error) {
    move(kept, live);
    undo();
    throw error;
  }
  return "Restore points/" + basename(folder) + "/pixlbox.sqlite";
}

// The earlier file is only read, then moved whole into Restore points.
function upgrade(directory, source, columns) {
  const { live, building } = names(directory);
  const size = statSync(live).size;
  const { bavail, bsize } = statfsSync(directory);
  if (bavail * bsize < size * 1.05 + 1e7) {
    source.close();
    throw fail(
      `PixlBox needs ${(size / 1e9 + 0.1).toFixed(1)} GB free to update this archive. Nothing was changed. Free up space on this drive and reopen PixlBox.`,
    );
  }
  try {
    restorePoints(directory);
  } catch (error) {
    source.close();
    throw error;
  }
  try {
    source.exec("BEGIN EXCLUSIVE");
  } catch {
    source.close();
    throw fail("Close the other copy of PixlBox, then reopen this one.");
  }
  const ids = source
    .prepare("SELECT rowid AS n FROM prints ORDER BY rowid")
    .all();
  const optional = (name, value) =>
    columns.includes(name) ? name : value + " AS " + name;
  const read = source.prepare(
    "SELECT id,title,taken,notes,version,original,scan,thumb,back," +
      optional("removed", "0") +
      "," +
      optional("faces", "'[]'") +
      "," +
      optional("importHash", "NULL") +
      " FROM prints WHERE rowid=?",
  );
  const target = create(building);
  target.exec("BEGIN");
  const write = printWriter(target);
  let done = 0;
  const bytes = (db, sql) => {
    const q = db.prepare(sql);
    q.setReadBigInts(true);
    return q.get().n;
  };
  function cancel() {
    for (const db of [source, target]) if (db.isOpen) db.close();
    discard(building);
  }
  function finish() {
    target.exec("COMMIT");
    const same =
      bytes(source, "SELECT count(*) AS n FROM prints") ===
        bytes(target, "SELECT count(*) AS n FROM prints") &&
      bytes(
        source,
        "SELECT coalesce(sum(length(original)+length(scan)+length(thumb)+coalesce(length(back),0)),0) AS n FROM prints",
      ) ===
        bytes(target, "SELECT coalesce(sum(length(bytes)),0) AS n FROM photos");
    if (!same) throw new Error("Copy mismatch");
    target.close();
    source.exec("ROLLBACK");
    source.close();
    const recovery = swap(directory, "Before update");
    return { db: openLive(directory), recovery };
  }
  return {
    upgrade: {
      total: ids.length,
      get done() {
        return done;
      },
      cancel,
      // Copies one print. Returns the opened archive after the last one.
      step() {
        try {
          if (done < ids.length) {
            write(read.get(ids[done].n));
            done++;
            return null;
          }
          return finish();
        } catch (cause) {
          cancel();
          if (cause.status) throw cause;
          throw Object.assign(
            fail(
              "PixlBox could not update this archive. Your photos are unchanged. Check disk space, close other copies of PixlBox and reopen it.",
            ),
            { cause },
          );
        }
      },
    },
  };
}

const running = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};
export const snapshotPrefix = ".snapshot-" + process.pid + "-";
// A crash can strand a full private copy of the archive. Leave copies that
// belong to another live process, such as a command line backup.
export function clearSnapshots(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const match = entry.name.match(/^\.snapshot-(?:(\d+)-)?[A-Za-z0-9]{6}$/);
    if (!match || !entry.isDirectory()) continue;
    const pid = Number(match[1]);
    const folder = join(directory, entry.name);
    try {
      const age = Date.now() - statSync(folder).mtimeMs;
      // This runs before we make any copy, so our own number is a reused one.
      const active = pid
        ? pid !== process.pid && running(pid) && age < 86_400_000
        : age < 3_600_000;
      if (!active) rmSync(folder, { recursive: true, force: true });
    } catch {
      /* Try again next time. */
    }
  }
}
