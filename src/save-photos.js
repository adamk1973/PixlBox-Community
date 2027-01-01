import { newFolder, photoName, extension, folderName } from "./pc-folder.js";
import { withDetails } from "./photo-details.js";
import { ZipWriter, BlobWriter, BlobReader } from "@zip.js/zip.js";

export async function savePhotos(prints, root, progress, read = fetch) {
  if (!prints.length) throw new Error("Choose at least one photo.");
  let save, finish;
  if (root) {
    const output = await newFolder(root);
    save = output.save;
    finish = async () => ({ name: output.name });
  } else {
    const zip = new ZipWriter(new BlobWriter("application/zip"), {
      level: 0,
      useWebWorkers: false,
    });
    const name = folderName();
    save = (dir, leaf, data) =>
      zip.add(name + "/" + (dir ? dir + "/" : "") + leaf, new BlobReader(data));
    finish = async () => ({ name: name + ".zip", blob: await zip.close() });
  }
  const notes = [];
  for (const [i, print] of prints.entries()) {
    const title = photoName(i, print.title);
    notes.push(
      [title, print.title, print.taken, print.people, print.notes]
        .filter(Boolean)
        .join("\r\n"),
    );
    for (const kind of print.hasBack
      ? ["scan", "original", "back"]
      : ["scan", "original"]) {
      const response = await read(
        "/api/prints/" + print.id + "/" + kind + "?version=" + print.version,
      );
      if (!response.ok)
        throw new Error(
          "A print changed or could not be read. Refresh the archive and retry.",
        );
      const source = await response.blob();
      // Edited fronts carry their details. Originals and backs stay identical.
      // The folder check compares what was written with this exact copy.
      const file = kind === "scan" ? await withDetails(source, print) : source;
      const label =
        kind === "back" ? "Back" : kind === "scan" ? "Front" : "Original";
      await save(
        kind === "original" ? "Originals" : "Photos",
        title + "_" + label + "." + extension(file),
        file,
      );
    }
    progress(i + 1);
  }
  await save(
    "",
    "Photo notes.txt",
    new Blob(["\uFEFF", notes.join("\r\n\r\n")], { type: "text/plain" }),
  );
  return finish();
}
