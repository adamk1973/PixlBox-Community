// Keep the written date on each print. A decade or a range isn't an exact year.
export function periodFor(date) {
  const text = date?.trim();
  if (!text) return { decade: "Undated", year: "" };
  const years = text.match(/\b[12]\d{2}(?:\d\b|0(?=s\b))/gi) || [];
  const decade = years[0]?.slice(0, 3);
  if (!decade || years.some((year) => !year.startsWith(decade)))
    return { decade: "Other dates", year: "" };
  const periodOnly = years.length > 1 || /\b[12]\d{2}0['’]?s\b/i.test(text);
  return { decade: decade + "0s", year: periodOnly ? "" : years[0] };
}

function savedNames(print) {
  // Older servers returned only the comma-separated text used by search.
  const names = print.peopleJson
    ? JSON.parse(print.peopleJson)
    : print.people?.split(", ") || [];
  return [...new Set(names.map((name) => name.trim()).filter(Boolean))];
}

export function buildTimeline(prints, { decade, year, person } = {}) {
  const entries = prints
    .filter((print) => !print.removed)
    .map((print) => ({
      print,
      names: savedNames(print),
      ...periodFor(print.taken),
    }))
    .sort(
      (a, b) =>
        a.decade.localeCompare(b.decade) ||
        (a.year || "9999").localeCompare(b.year || "9999"),
    );
  const decades = [...new Set(entries.map((entry) => entry.decade))];
  const people = [...new Set(entries.flatMap((entry) => entry.names))].sort(
    (a, b) => a.localeCompare(b),
  );
  const years = new Set();
  const groups = new Map();
  let count = 0;
  for (const entry of entries) {
    if (decade && entry.decade !== decade) continue;
    if (entry.year) years.add(entry.year);
    if (year && entry.year !== year) continue;
    if (person && !entry.names.includes(person)) continue;
    if (!groups.has(entry.decade)) groups.set(entry.decade, []);
    groups.get(entry.decade).push(entry);
    count++;
  }
  return { decades, years: [...years], people, groups, count };
}
