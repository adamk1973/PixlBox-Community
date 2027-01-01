import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { requireSpace, snapshot } from "./backup.js";
import {
  hashIndex,
  photosTable,
  printWriter,
  printsTable,
  snapshotPrefix,
} from "./storage.js";

function requireThat(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}

const invalid = "Choose a valid PixlBox Community SQLite backup.";
const expired = "This backup request expired. Start again.";
const conflict =
  "Your archive changed. Review the backup again before restoring.";
const fields = "id,title,taken,notes,original,scan,thumb,back,version";
const allFields = fields + ",removed,faces,importHash";
const legacyTable =
  "CREATE TABLE prints(id TEXT PRIMARY KEY,title TEXT,taken TEXT,notes TEXT,original BLOB,scan BLOB,thumb BLOB,back BLOB,version INTEGER DEFAULT 1";
const singleTable =
  legacyTable +
  ",removed INTEGER DEFAULT 0,faces TEXT DEFAULT '[]',importHash TEXT";
const normalize = (sql) => sql.replaceAll(" NOT NULL", "").replace(/\s/g, "");

// Never attach a supplied database, run its DDL, or copy it over our live file.
// Allow only the three released PixlBox schemas, then copy validated data rows.
function inspect(file, { imageType, namedFaces }, insert) {
  let source;
  try {
    source = new DatabaseSync(file, { readOnly: true, defensive: true });
    source.exec(
      "PRAGMA trusted_schema=OFF; PRAGMA cell_size_check=ON; PRAGMA mmap_size=0; BEGIN",
    );
    const schema = source
      .prepare("SELECT type,name,sql FROM sqlite_schema LIMIT 6")
      .all();
    const has = (type, name, sql) =>
      schema.some(
        (x) =>
          x.type === type &&
          x.name === name &&
          (sql ? x.sql && normalize(x.sql) === normalize(sql) : x.sql === null),
      );
    const automatic = has("index", "sqlite_autoindex_prints_1");
    const legacy =
      schema.length === 2 &&
      automatic &&
      has("table", "prints", legacyTable + ") STRICT");
    const single =
      schema.length === 3 &&
      automatic &&
      has("table", "prints", singleTable + ") STRICT") &&
      has("index", "bulk_original", hashIndex);
    const split =
      schema.length === 5 &&
      automatic &&
      has("table", "prints", printsTable) &&
      has("table", "photos", photosTable) &&
      has("index", "sqlite_autoindex_photos_1") &&
      has("index", "bulk_original", hashIndex);
    requireThat(legacy || single || split, invalid);
    requireThat(
      source.prepare("PRAGMA integrity_check(1)").get().integrity_check ===
        "ok",
      invalid,
    );
    if (split)
      requireThat(
        !source
          .prepare(
            "SELECT 1 FROM photos WHERE kind NOT IN ('original','scan','thumb','back') OR print NOT IN (SELECT id FROM prints) LIMIT 1",
          )
          .get(),
        invalid,
      );
    const photo = (kind) =>
      `(SELECT bytes FROM photos WHERE print=prints.id AND kind='${kind}') AS ${kind}`;
    const columns = split
      ? "id,title,taken,notes,version,removed,faces,importHash," +
        ["original", "scan", "thumb", "back"].map(photo).join(",")
      : legacy
        ? fields + ",0 AS removed,'[]' AS faces,NULL AS importHash"
        : allFields;
    const bad = source
      .prepare(
        `SELECT 1 FROM (SELECT ${columns} FROM prints)
      WHERE length(original)>33554432 OR length(scan)>33554432 OR length(thumb)>33554432
      OR length(back)>33554432 OR length(faces)>1048576 OR length(title)>160
      OR length(notes)>8000 OR length(taken)>60 OR length(id)<>36 OR length(importHash)>64 LIMIT 1`,
      )
      .get();
    requireThat(!bad, invalid);
    let active = 0,
      trash = 0;
    for (const row of source
      .prepare("SELECT " + columns + " FROM prints ORDER BY rowid")
      .iterate()) {
      requireThat(
        /^[0-9a-f-]{36}$/.test(row.id) &&
          row.title?.trim() &&
          row.title.length <= 160 &&
          typeof row.taken === "string" &&
          row.taken.length <= 60 &&
          typeof row.notes === "string" &&
          row.notes.length <= 8000 &&
          [0, 1].includes(row.removed) &&
          Number.isSafeInteger(row.version) &&
          row.version >= 1 &&
          row.version < Number.MAX_SAFE_INTEGER - 1 &&
          typeof row.faces === "string",
        invalid,
      );
      imageType(
        Buffer.from(
          row.original.buffer,
          row.original.byteOffset,
          row.original.byteLength,
        ),
      );
      if (row.back !== null)
        imageType(
          Buffer.from(
            row.back.buffer,
            row.back.byteOffset,
            row.back.byteLength,
          ),
        );
      for (const scan of [row.scan, row.thumb])
        requireThat(
          imageType(
            Buffer.from(scan.buffer, scan.byteOffset, scan.byteLength),
          ) === "image/jpeg",
          invalid,
        );
      if (row.importHash !== null)
        requireThat(
          createHash("sha256").update(row.original).digest("hex") ===
            row.importHash,
          invalid,
        );
      row.faces = namedFaces(row.faces);
      if (row.removed) trash++;
      else active++;
      insert?.(row);
    }
    return { active, trash };
  } catch (error) {
    if (insert && error.code === "ERR_SQLITE_ERROR") throw error;
    requireThat(false, invalid);
  } finally {
    source?.close();
  }
}

function revision(db) {
  return (
    db.prepare("SELECT total_changes() AS edits").get().edits +
    "/" +
    db.prepare("PRAGMA data_version").get().data_version
  );
}

function replace(db, validators, pending) {
  // The recovery copy keeps these photos, so skip overwriting them here.
  db.exec("PRAGMA secure_delete=OFF");
  db.exec("BEGIN IMMEDIATE");
  try {
    requireThat(revision(db) === pending.revision, conflict, 409);
    // Older tabs must not be able to overwrite a restored print with stale metadata.
    const floor = Math.max(
      Date.now(),
      db.prepare("SELECT coalesce(max(version),0) AS highest FROM prints").get()
        .highest + 1,
    );
    db.exec("DELETE FROM photos; DELETE FROM prints");
    const save = printWriter(db);
    const summary = inspect(pending.file, validators, (row) =>
      save({ ...row, version: Math.max(floor, row.version + 1) }),
    );
    db.exec("COMMIT");
    return summary;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  } finally {
    db.exec("PRAGMA secure_delete=ON");
  }
}

export function createBackupService({
  db,
  directory,
  changed = () => {},
  freeBytes,
  ...validators
}) {
  let epoch = 0,
    busy = false,
    pending = null;
  const clear = async (entry) => {
    if (!entry) return;
    if (entry === pending) pending = null;
    clearTimeout(entry.timer);
    await rm(entry.folder, {
      recursive: true,
      force: true,
      maxRetries: 3,
    }).catch(() => {});
  };
  function hold(kind, folder, file) {
    const entry = {
      kind,
      folder,
      file,
      id: randomUUID(),
      revision: revision(db),
    };
    entry.timer = setTimeout(() => void clear(entry), 10 * 60 * 1000).unref();
    pending = entry;
    return entry.id;
  }
  // Replacing needs the safety copy, and room for SQLite to undo the change or
  // to grow into a larger archive.
  async function requireRestoreSpace(incoming, uploaded) {
    const { size } = await stat(join(directory, "pixlbox.sqlite"));
    await requireSpace(
      directory,
      size + Math.max(size, incoming) + (uploaded ? 0 : incoming),
      "your archive to restore this backup",
      freeBytes,
    );
  }
  return {
    get busy() {
      return busy;
    },
    get epoch() {
      return epoch;
    },
    checkEpoch(value) {
      requireThat(epoch === value, conflict, 409);
    },
    close() {
      void clear(pending);
    },
    async handle({ req, res, path, json }) {
      requireThat(
        !busy,
        "A backup operation is in progress. Try again shortly.",
        409,
      );
      busy = true;
      let temp;
      try {
        if (req.method === "POST" && path === "/api/backup") {
          await clear(pending);
          temp = await mkdtemp(join(directory, snapshotPrefix));
          const file = await snapshot(directory, temp, freeBytes);
          const { size } = await stat(file);
          const id = hold("download", temp, file);
          temp = null;
          return json({ id, size });
        }
        if (req.method === "POST" && path === "/api/backup/review") {
          await clear(pending);
          const size = Number(req.headers["content-length"]);
          requireThat(Number.isSafeInteger(size) && size >= 512, invalid);
          await requireRestoreSpace(size, false);
          temp = await mkdtemp(join(directory, snapshotPrefix));
          const file = join(temp, "review.sqlite");
          await pipeline(
            req,
            createWriteStream(file, { flags: "wx", mode: 0o600 }),
          );
          const summary = inspect(file, validators);
          const current = db
            .prepare("SELECT count(*) AS total FROM prints")
            .get().total;
          const id = hold("restore", temp, file);
          temp = null;
          return json({ id, ...summary, current });
        }
        const entry = pending;
        requireThat(entry && path === "/api/backup/" + entry.id, expired, 409);
        if (
          req.method === "POST" &&
          req.headers["x-backup-action"] === "discard"
        ) {
          await clear(entry);
          return json({ discarded: true });
        }
        pending = null;
        clearTimeout(entry.timer);
        temp = entry.folder;
        if (req.method === "GET" && entry.kind === "download") {
          const { size } = await stat(entry.file);
          const name =
            "PixlBox-" +
            new Date().toISOString().replace(/[:.]/g, "-") +
            ".sqlite";
          res.writeHead(200, {
            "Content-Type": "application/octet-stream",
            "Content-Length": size,
            "Content-Disposition": 'attachment; filename="' + name + '"',
          });
          // The ticket has been consumed. Only the immutable snapshot is in
          // use now. Release the catalog lock before the client can finish
          // reading the last byte and immediately request a restore review.
          const stream = pipeline(createReadStream(entry.file), res);
          temp = null;
          return stream
            .catch(() => {}) // a download can be cancelled after headers
            .finally(() => clear({ folder: entry.folder }));
        }
        requireThat(
          req.method === "POST" &&
            entry.kind === "restore" &&
            req.headers["x-backup-action"] === "replace",
          "Confirm the restore first.",
          403,
        );
        requireThat(revision(db) === entry.revision, conflict, 409);
        await requireRestoreSpace((await stat(entry.file)).size, true);
        const recovery = await snapshot(
          directory,
          join(directory, "Restore points"),
          freeBytes,
        );
        const summary = replace(db, validators, entry);
        epoch++;
        changed();
        return json({
          ...summary,
          recovery:
            "Restore points/" + basename(dirname(recovery)) + "/pixlbox.sqlite",
        });
      } finally {
        busy = false;
        if (temp) await clear({ folder: temp });
      }
    },
  };
}
