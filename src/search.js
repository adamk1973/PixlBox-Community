// Searching reads the same few fields on every keystroke. Keep their joined
// text for as long as the print itself is unchanged.
const texts = new WeakMap();
function searchable(print) {
  let text = texts.get(print);
  if (text === undefined) {
    text = [print.title, print.taken, print.notes, print.people || ""]
      .join(" ")
      .toLowerCase();
    texts.set(print, text);
  }
  return text;
}

export function findPrints(prints, { query = "", filter = "all", sort } = {}) {
  const words = query.toLowerCase().trim().split(/\s+/);
  const found = prints.filter(
    (p) =>
      (filter === "all" ||
        (filter === "paired" && p.hasBack) ||
        (filter === "front" && !p.hasBack) ||
        (filter === "undated" && !p.taken?.trim())) &&
      words.every((word) => searchable(p).includes(word)),
  );
  if (sort === "title") {
    const { compare } = new Intl.Collator(undefined, { numeric: true });
    found.sort((a, b) => compare(a.title, b.title));
  }
  return found;
}
