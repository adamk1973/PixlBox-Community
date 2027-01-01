import test from "node:test";
import assert from "node:assert/strict";
import { buildTimeline, periodFor } from "../src/timeline.js";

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
