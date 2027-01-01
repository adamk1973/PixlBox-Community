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
      groups.set(key, { front: [], a: [], back: [], title });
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
    });
  }
  return { items, warnings };
}

function xml(value) {
  return value
    .replace(
      /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,
      "",
    )
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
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
    xml(text) +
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
  for await (const entry of folder.keys())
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
