import { fold } from "./search.js";

// A two-digit year is read as 19xx only when 20xx would still be in the future.
// In 2027 that makes '28 to '99 clear, while '00 to '27 could be either century
// and stays under "Other dates" until someone writes the year in full.
const currentYear = () => new Date().getFullYear();
const centuries = (digits, now) =>
  ["19", "20"]
    .map((century) => century + digits)
    .filter((year) => Number(year) <= now);

export const monthNames =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
export const seasonNames =
  "spring|summer|autumn|fall|winter|christmas|xmas|easter|thanksgiving";
const day = (n) => n >= 1 && n <= 31;
const month = (n) => n >= 1 && n <= 12;

// Each pattern captures the two digits as "yy". Without an apostrophe or a full
// day and month, digits up to 31 could be a day, so they are left alone.
const shortDates = [
  [/(?<!\w)['’‘`´]?(?<yy>[1-9]0)(?=['’]?s\b)/dgi],
  [/(?<!\w)['’‘`´](?<yy>\d\d)(?![\w'’])/dg],
  [
    new RegExp(
      `\\b(?:${monthNames}|${seasonNames})\\b[\\s.,•·/-]*(?:\\d{1,2}(?:st|nd|rd|th)?[\\s.,/-]+)?(?<yy>\\d\\d)(?![\\w'’])`,
      "dgi",
    ),
    ({ yy }) => yy > 31,
  ],
  [
    /(?<![\d/.-])(?<a>\d{1,2})(?<mark>[/.-])(?<b>\d{1,2})\k<mark>(?<yy>\d\d)(?![\d/.-])/dg,
    ({ a, b }) => (month(a) && day(b)) || (day(a) && month(b)),
  ],
  [
    /(?<![\d/.-])(?<yy>\d\d)(?<mark>[/.-])(?<m>\d\d)\k<mark>(?<d>\d\d)(?![\d/.-])/dg,
    ({ yy, m, d }) => yy > 31 && month(m) && day(d),
  ],
  [
    /(?<![\d/.-])(?<m>\d{1,2})\/(?<yy>\d\d)(?![\d/.-])/dg,
    ({ m, yy }) => month(m) && yy > 31,
  ],
];

const fullYears = (text) => text.match(/\b[12]\d{2}(?:\d\b|0(?=s\b))/gi) || [];

// The two-digit years in a written date, in reading order.
function shortYears(text, now) {
  if (fullYears(text).length) return [];
  const found = new Map();
  for (const [pattern, accept] of shortDates)
    for (const match of text.matchAll(pattern)) {
      const { groups, indices } = match;
      if (accept && !accept(groups)) continue;
      const [start, end] = indices.groups.yy;
      found.set(start, { start, end, years: centuries(groups.yy, now) });
    }
  return [...found.values()].sort((a, b) => a.start - b.start);
}

// Ways to write a short date with its full year: none, one when the year is
// clear, or one for each century. The caller offers them and never applies them.
export function fullYearChoices(date, now = currentYear()) {
  const text = date?.trim() || "";
  const short = shortYears(text, now);
  if (!short.length) return [];
  const clear = short.every(({ years }) => years.length === 1);
  if (!clear && short.length > 1) return [];
  return short[0].years.map((year, choice) => {
    let full = text;
    for (const { start, end, years } of short.toReversed()) {
      const mark = /['’‘`´]/.test(full[start - 1] || "") ? 1 : 0;
      full =
        full.slice(0, start - mark) +
        years[clear ? 0 : choice] +
        full.slice(end);
    }
    return { year, text: full };
  });
}

// Keep the written date on each print. A decade or a range isn't an exact year.
export function periodFor(date, now = currentYear()) {
  const text = date?.trim();
  if (!text) return { decade: "Undated", year: "" };
  let years = fullYears(text);
  if (!years.length) {
    const short = shortYears(text, now);
    if (short.every((entry) => entry.years.length === 1))
      years = short.map((entry) => entry.years[0]);
  }
  const decade = years[0]?.slice(0, 3);
  if (!decade || years.some((year) => !year.startsWith(decade)))
    return { decade: "Other dates", year: "" };
  const periodOnly = years.length > 1 || /\d0['’]?s\b/i.test(text);
  return { decade: decade + "0s", year: periodOnly ? "" : years[0] };
}

export function savedNames(print) {
  // Older servers returned only the comma-separated text used by search.
  const names = print.peopleJson
    ? JSON.parse(print.peopleJson)
    : print.people?.split(", ") || [];
  return [...new Set(names.map((name) => name.trim()).filter(Boolean))];
}

// "José" and "Jose" are one person in the filter. Show the spelling with accents.
function peopleIn(entries) {
  const people = new Map();
  for (const name of entries.flatMap((entry) => entry.names)) {
    const key = fold(name),
      shown = people.get(key);
    if (!shown || name.normalize("NFD").length > shown.normalize("NFD").length)
      people.set(key, name);
  }
  return [...people.values()].sort((a, b) => a.localeCompare(b));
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
  const people = peopleIn(entries);
  const who = person && fold(person);
  const years = new Set();
  const groups = new Map();
  let count = 0;
  for (const entry of entries) {
    if (decade && entry.decade !== decade) continue;
    if (entry.year) years.add(entry.year);
    if (year && entry.year !== year) continue;
    if (who && !entry.names.some((name) => fold(name) === who)) continue;
    if (!groups.has(entry.decade)) groups.set(entry.decade, []);
    groups.get(entry.decade).push(entry);
    count++;
  }
  return { decades, years: [...years], people, groups, count };
}
