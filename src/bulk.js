// Changes to a selection go through the same versioned saves as a single print,
// one after another. Nothing is overwritten if a print changed in another tab.
const limit = 8000;
// Forms send each line break as two characters, and the server counts both.
export const tooLong = (notes) =>
  notes.replace(/\r?\n/g, "\r\n").length > limit;

function fieldsFor(print, task, value) {
  const notes =
    task === "notes"
      ? [print.notes, value].filter(Boolean).join("\n")
      : print.notes;
  if (tooLong(notes))
    throw new Error("Its notes would be longer than 8,000 characters.");
  return { taken: task === "date" ? value : print.taken, notes };
}

// Forms send line breaks as CRLF, so a saved note differs from the one sent.
const sameText = (a, b) =>
  a.replaceAll("\r\n", "\n") === b.replaceAll("\r\n", "\n");

function form(fields) {
  const data = new FormData();
  for (const [key, entry] of Object.entries(fields)) data.set(key, entry);
  return data;
}

export async function changePrints(prints, task, value, send, progress) {
  const changed = [],
    failed = [];
  for (const [i, print] of prints.entries()) {
    let fields;
    try {
      if (task === "trash" || task === "restore")
        changed.push(
          await send("prints/" + print.id + "/" + task, String(print.version)),
        );
      else {
        fields = fieldsFor(print, task, value);
        const { id, title, version } = print;
        changed.push(
          await send("prints", form({ id, title, version, ...fields })),
        );
      }
    } catch (e) {
      failed.push({ print, fields, message: e.message });
      if (e.offline) {
        for (const rest of prints.slice(i + 1))
          failed.push({ print: rest, message: "Not tried yet." });
        break;
      }
    }
    progress?.(i + 1);
  }
  return { changed, failed };
}

// Before a retry, compare each failure with the archive as it is now. A reply
// lost on the way back can hide a change that was saved, and a note must not be
// added twice.
export function reviewFailures(failed, latest, task) {
  const byId = new Map(latest.map((print) => [print.id, print]));
  const ready = [],
    saved = [],
    gone = [];
  for (const { print, fields } of failed) {
    const now = byId.get(print.id);
    if (!now || (now.removed && task !== "restore"))
      (now && task === "trash" ? saved : gone).push(print);
    else if (
      task === "restore"
        ? !now.removed
        : fields &&
          now.version > print.version &&
          now.taken === fields.taken &&
          sameText(now.notes, fields.notes)
    )
      saved.push(now);
    else ready.push(now);
  }
  return { ready, saved, gone };
}
