import test from "node:test";
import assert from "node:assert/strict";
import { bestTurn } from "../public/models/faces.js";
import { chooseTurn, layoutOf } from "../src/upright.js";

const quad = (left, top, right, bottom) => [
  [left, top],
  [right, top],
  [right, bottom],
  [left, bottom],
];

test("a turn needs a clear face that reads better than every other direction", () => {
  assert.equal(bestTurn([0, 0.68, 0.26, 0.25]), 1);
  assert.equal(bestTurn([0.8, 0, 0.1, 0]), 0);
  assert.equal(bestTurn([0, 0, 0, 0.12]), null);
  assert.equal(bestTurn([0.5, 0, 0.45, 0]), null);
  assert.equal(bestTurn([0, 0, 0, 0]), null);
});

test("faces decide first, then the last print photographed the same way", () => {
  const small = { width: 788, height: 1400 };
  const sideways = layoutOf({ small, corners: quad(0.08, 0.15, 0.92, 0.85) });
  const across = layoutOf({ small, corners: quad(0.08, 0.4, 0.92, 0.65) });
  assert.equal(sideways, "tall-tall");
  assert.equal(across, "tall-wide");
  const last = { layout: sideways, turns: 1 };
  assert.deepEqual(chooseTurn(null, sideways, last), {
    turns: 1,
    turnedBy: "last",
  });
  assert.equal(chooseTurn(null, across, last).turns, 0);
  assert.equal(chooseTurn(null, sideways, null).turns, 0);
  assert.deepEqual(chooseTurn(0, sideways, last), {
    turns: 0,
    turnedBy: "face",
  });
});
