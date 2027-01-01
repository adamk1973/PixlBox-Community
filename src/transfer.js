import { escapeXml } from "./photo-metadata.js";
import { fullYearChoices, monthNames, seasonNames } from "./timeline.js";

const junk = /^(?:\.DS_Store|\._.*|Thumbs\.db|desktop\.ini)$/i;
function skipReason(name, hidden) {
  if (hidden) return "hidden file or folder";
  const [, ending] = name.match(/\.(hei[cf]|tiff?)$/i) || [];
  if (ending) return ending.toUpperCase() + " file, convert it to JPEG first";
  return "not a JPEG, PNG or WebP photo";
}

// Choose photos reviews every file as its own print.
export const looksPaired = (files) =>
  planImport(files).items.some((item) => item.back || item.enhanced);

export function planImport(files) {
  const groups = new Map(),
    warnings = [],
    items = [];
  for (const f of files) {
    const path = f.webkitRelativePath || f.name;
    const parts = path.match(/^(.*\/)?([^/]+?)\.(jpe?g|png|webp)$/i);
    const hidden = path.split("/").some((segment) => segment.startsWith("."));
    if (!parts || hidden) {
      // Windows and macOS leave these in photo folders. Nobody misses them.
      if (!junk.test(path.split("/").pop()))
        warnings.push(path + " · " + skipReason(path, hidden));
      continue;
    }
    const [, dir = "", stem] = parts;
    const suffix = stem.match(/_(front|back|a|b)$/i);
    const title = suffix ? stem.slice(0, -suffix[0].length) : stem;
    const key = dir + title.toLowerCase();
    if (!groups.has(key))
      groups.set(key, { front: [], a: [], back: [], dir, title });
    const group = groups.get(key);
    const side = suffix?.[1].toLowerCase();
    if (side === "front") group.named = true;
    group[
      side === "back" || side === "b" ? "back" : side === "a" ? "a" : "front"
    ].push(f);
  }
  for (const [key, g] of groups) {
    // Epson FastFoto writes Fair.jpg, a color-corrected Fair_a.jpg and the back
    // as Fair_b.jpg. Without a plain file, _a is simply the front.
    const enhanced =
      g.front.length === 1 && !g.named && g.a.length === 1 ? g.a[0] : undefined;
    if (!enhanced) g.front.push(...g.a);
    if (g.front.length !== 1 || g.back.length > 1 || !g.title.trim()) {
      warnings.push(
        key +
          " · " +
          (!g.front.length ? "no matching front" : "ambiguous pair"),
      );
      continue;
    }
    items.push({
      file: g.front[0],
      back: g.back[0],
      enhanced,
      title: g.title.slice(0, 160),
      // Offered in the review. The person importing decides whether to use it.
      taken: dateFromFolders(g.dir),
    });
  }
  return { items, warnings };
}

const year = "(?:1[89]\\d\\d|20\\d\\d)";
const named = `(?:${monthNames}|${seasonNames})`;
const exactDay = new RegExp(
  `\\b${year}([-. ])(?:0[1-9]|1[0-2])\\1(?:0[1-9]|[12]\\d|3[01])\\b`,
);
const namedFirst = new RegExp(
  `\\b${named}\\b\\.?,? (?:\\d{1,2}(?:st|nd|rd|th)?,? )?${year}\\b`,
  "i",
);
const namedAfter = new RegExp(`\\b(${year})[ ,-]+(${named})\\b`, "i");
const yearMonth = new RegExp(`\\b${year}-(?:0[1-9]|1[0-2])\\b(?!-)`);
const yearRange = new RegExp(`\\b${year} ?[-–] ?(?:${year}|\\d\\d)\\b`);
const decadeName = new RegExp(`\\b${year}['’]?s\\b`);

function dateInName(name) {
  let text = name.replace(/[_\s]+/g, " ").trim();
  // These name the day of scanning or a counter, not the day of the photo.
  if (
    /\b(?:(?:re)?scan(?:s|ned|ning|ner)?|digiti[sz]ed|import(?:s|ed)?|upload(?:s|ed)?|backups?|exports?)\b/i.test(
      text,
    )
  )
    return "";
  const choices = fullYearChoices(text);
  if (choices.length === 1) text = choices[0].text;
  const day = text.match(exactDay)?.[0];
  if (day) return day.replace(/[. ]/g, "-");
  const years = new Set(text.match(new RegExp(`\\b${year}(?!\\d)`, "g")));
  const range = text.match(yearMonth)?.[0] || text.match(yearRange)?.[0];
  if (range) return range;
  if (years.size !== 1 || [...years][0] > new Date().getFullYear()) return "";
  const decade = text.match(decadeName)?.[0];
  if (decade) return decade;
  const before = text.match(namedFirst)?.[0];
  if (before) return before;
  const after = text.match(namedAfter);
  // "1978 Christmas" reads better with its year last, like a written date.
  return after ? after[2] + " " + after[1] : [...years][0];
}

// A folder is more specific than its parent. Numbers in file names are too often
// counters, and the option only promises folder years.
export function dateFromFolders(path) {
  const names = path.split("/");
  let found = "";
  while (!found && names.length) found = dateInName(names.pop());
  return found.slice(0, 60);
}

export function sidecar(print, side) {
  const text = [
    print.title + (side === "back" ? " (back)" : ""),
    print.taken,
    print.people,
    print.notes,
  ]
    .filter(Boolean)
    .join("\n");
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description><rdf:Alt><rdf:li xml:lang="x-default">' +
    escapeXml(text) +
    "</rdf:li></rdf:Alt></dc:description></rdf:Description></rdf:RDF></x:xmpmeta>"
  );
}

async function write(folder, name, data) {
  const handle = await folder.getFileHandle(name, { create: true });
  const writer = await handle.createWritable();
  try {
    await writer.write(data);
    await writer.close();
  } catch (err) {
    await writer.abort().catch(() => {});
    throw err;
  }
}

export async function exportPrints(root, prints, progress, read = fetch) {
  const name =
    "PixlBox-" +
    new Date().toISOString().slice(0, 10) +
    "-" +
    crypto.randomUUID().slice(0, 8);
  const folder = await root.getDirectoryHandle(name, { create: true });
  for await (const _ of folder.keys())
    throw new Error("Destination already has files. Choose another folder.");
  let count = 0;
  for (const p of prints) {
    for (const side of p.hasBack ? ["scan", "back"] : ["scan"]) {
      const response = await read(
        "/api/prints/" + p.id + "/" + side + "?version=" + p.version,
      );
      if (!response.ok)
        throw new Error(
          "A print changed or could not be read. Check the partial export, reload and retry.",
        );
      const file = await response.blob();
      const ext = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
      }[file.type];
      if (!ext) throw new Error("Unexpected image type.");
      const filename = p.id + (side === "back" ? "_back." : "_front.") + ext;
      await write(folder, filename + ".xmp", sidecar(p, side));
      await write(folder, filename, file);
    }
    progress(++count);
  }
  return name;
}
