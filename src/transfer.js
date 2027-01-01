import { escapeXml } from "./photo-metadata.js";
import { fullYearChoices, monthNames, seasonNames } from "./timeline.js";

export function planImport(files) {
  const groups = new Map(),
    warnings = [],
    items = [];
  for (const f of files) {
    const path = f.webkitRelativePath || f.name;
    const parts = path.match(/^(.*\/)?([^/]+?)\.(jpe?g|png|webp)$/i);
    if (!parts || path.split("/").some((segment) => segment.startsWith("."))) {
      warnings.push(path + " · skipped file");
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
      taken: dateFromPath(g.dir + g.title),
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

function dateInName(name, isFile) {
  let text = name.replace(/[_\s]+/g, " ").trim();
  // These name the day of scanning or a counter, not the day of the photo.
  if (
    /\b(?:(?:re)?scan(?:s|ned|ning|ner)?|digiti[sz]ed|import(?:s|ed)?|upload(?:s|ed)?|backups?|exports?)\b/i.test(
      text,
    )
  )
    return "";
  if (
    isFile &&
    (!/[a-z]{2}/i.test(text) ||
      /^(?:img|dsc[nf]?|cimg|pxl|p|pict?|pic|photo|image|picture|print|file|doc|box|epson|fastfoto)[ -]*\d/i.test(
        text,
      ))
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

// A file name is more specific than its folder, and a folder than its parent.
export function dateFromPath(path) {
  const names = path.split("/");
  const file = names.pop();
  let found = dateInName(file, true);
  while (!found && names.length) found = dateInName(names.pop(), false);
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
