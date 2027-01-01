import { addMetadata } from "./photo-metadata.js";
import { savedNames } from "./timeline.js";

// A copy of an edited front that carries its title, date, names and notes.
// The archive and the original are never written.
export async function withDetails(file, print) {
  if (file.type !== "image/jpeg") return file;
  const people = savedNames(print);
  const bytes = addMetadata(new Uint8Array(await file.arrayBuffer()), {
    title: print.title,
    description: print.notes,
    date: print.taken,
    people,
    // Many viewers search keywords but not the people field.
    keywords: people,
  });
  return new Blob([bytes], { type: file.type });
}
