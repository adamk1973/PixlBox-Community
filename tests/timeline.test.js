import test from "node:test";
import assert from "node:assert/strict";
import { buildTimeline, fullYearChoices, periodFor } from "../src/timeline.js";

test("timeline uses a written year without inventing dates for decades or ranges", () => {
  for (const value of [
    "1948",
    "Summer 1948",
    "circa 1948",
    "1948-06-18",
    "12/26/1948",
  ])
    assert.deepEqual(periodFor(value), { decade: "1940s", year: "1948" });
  for (const value of ["late 1940s", "1940’s", "1940's", "1942–1947"])
    assert.deepEqual(periodFor(value), { decade: "1940s", year: "" });
  for (const value of ["1958 or 1962", "Winter break", "1245789"])
    assert.deepEqual(periodFor(value), { decade: "Other dates", year: "" });
  for (const value of [null, "", "  "])
    assert.deepEqual(periodFor(value), { decade: "Undated", year: "" });
});

test("two-digit years are 19xx only when 20xx would be in the future", () => {
  const at = (value) => periodFor(value, 2027);
  for (const value of [
    "7/4/78",
    "4.7.78",
    "78-07-04",
    "7/78",
    "Summer '78",
    "Summer ’78",
    "Summer 78",
    "'78",
    "JUL 78",
    "JUL • 78",
    "Jul '78",
    "July 4, 78",
    "4 July 78",
  ])
    assert.deepEqual(at(value), { decade: "1970s", year: "1978" }, value);
  for (const value of ["the '70s", "70s", "70's", "'72 or '74"])
    assert.deepEqual(at(value), { decade: "1970s", year: "" }, value);
  assert.equal(at("1/2/34").year, "1934");
  assert.equal(at("'28").year, "1928");
  // Either century, a day of the month, or no date at all.
  for (const value of [
    "'27",
    "7/4/05",
    "'20s",
    "July 14",
    "July 28",
    "July 28-30",
    "7/14",
    "Lot 78",
    "5'10 tall",
    "13/13/78",
    "'78 or '82",
  ])
    assert.deepEqual(at(value), { decade: "Other dates", year: "" }, value);
  // The clear range moves with the calendar.
  assert.equal(periodFor("'28", 2028).decade, "Other dates");
});

test("full-year suggestions keep the rest of the written date", () => {
  const offers = (value) => fullYearChoices(value, 2027).map((c) => c.text);
  assert.deepEqual(offers("Summer '78"), ["Summer 1978"]);
  assert.deepEqual(offers("7/4/78"), ["7/4/1978"]);
  assert.deepEqual(offers("mid '70s"), ["mid 1970s"]);
  assert.deepEqual(offers("'72 or '74"), ["1972 or 1974"]);
  assert.deepEqual(offers("Spring '05"), ["Spring 1905", "Spring 2005"]);
  for (const value of ["1978", "July 14", "'78, 1978", "", null])
    assert.deepEqual(offers(value), []);
});

const prints = [
  { title: "Unsorted", taken: "" },
  { title: "Box of slides", taken: "1950s" },
  {
    title: "Christmas",
    taken: "1957",
    peopleJson: '["Lee, Sue","Jean","Jean"]',
  },
  { title: "Picnic", taken: "Summer 1952", people: "Lee, Jean" },
  { title: "Camp", taken: "1938", peopleJson: '["Lee, Sue"]' },
  { title: "Spring", taken: "Before the move", notes: "Alice, 1955" },
  { title: "Hidden", taken: "2014", peopleJson: '["Alice"]', removed: 1 },
];

test("timeline groups active prints by decade in chronological order and leaves originals untouched", () => {
  const original = structuredClone(prints);
  const all = buildTimeline(prints);
  assert.deepEqual(all.decades, ["1930s", "1950s", "Other dates", "Undated"]);
  assert.deepEqual(all.years, ["1938", "1952", "1957"]);
  assert.deepEqual(
    all.groups.get("1950s").map((p) => p.print.title),
    ["Picnic", "Christmas", "Box of slides"],
  );
  assert.deepEqual(all.people, ["Jean", "Lee", "Lee, Sue"]);
  assert.equal(all.count, 6);
  assert.deepEqual(prints, original);
});

test("one person spelled with and without accents is one choice", () => {
  const album = ["Jose", "José", "Jose\u0301", "Ann"].map((name) => ({
    title: name,
    taken: "",
    peopleJson: JSON.stringify([name]),
  }));
  const { people } = buildTimeline(album);
  assert.deepEqual(people, ["Ann", "José"]);
  assert.equal(buildTimeline(album, { person: "José" }).count, 3);
});

test("timeline combines exact named faces with years and decades, including empty matches", () => {
  const filtered = buildTimeline(prints, {
    decade: "1950s",
    year: "1957",
    person: "Lee, Sue",
  });
  assert.equal(filtered.count, 1);
  assert.deepEqual(filtered.years, ["1952", "1957"]);
  assert.deepEqual(filtered.groups.get("1950s")[0].names, ["Lee, Sue", "Jean"]);
  assert.equal(buildTimeline(prints, { person: "Lee" }).count, 1);
  assert.equal(buildTimeline(prints, { person: "Alice" }).count, 0);
  assert.equal(
    buildTimeline(prints, { person: "Lee, Sue", year: "1952" }).count,
    0,
  );
  assert.equal(buildTimeline(prints, { decade: "Undated" }).count, 1);
});
