import test from "node:test";
import assert from "node:assert/strict";
import { ZipReader, BlobReader, Uint8ArrayWriter } from "@zip.js/zip.js";
import { readFile } from "node:fs/promises";
import { changePrints, reviewFailures, tooLong } from "../src/bulk.js";
import { parseRoute, routeHash } from "../src/navigation.js";
import { api, openImage } from "../src/client.js";
import {
  facesAfterEdit,
  likeness,
  readStamp,
  savedEdit,
  stampScan,
} from "../src/reedit.js";
import { fullFrame, scanSize } from "../src/imaging.js";
import { savePhotos } from "../src/save-photos.js";
import { findPrints } from "../src/search.js";

const id = "00000000-0000-4000-8000-000000000001";

test("addresses name a view or a print, and anything else opens the archive", () => {
  for (const [view, value] of [
    ["print", id],
    ["timeline", ""],
    ["trash", ""],
    ["import", ""],
    ["archive", ""],
  ])
    assert.deepEqual(parseRoute(routeHash(view, value)), { view, id: value });
  for (const hash of ["", "#", "#/", "#/print/../x", "#/print", "#/nope", "#x"])
    assert.deepEqual(parseRoute(hash), { view: "archive", id: "" });
});

test("search combines words, sides and missing dates and sorts numbers in titles", () => {
  const prints = [
    { title: "Fair 10", taken: "1941", notes: "Vermont", hasBack: 1 },
    { title: "Fair 2", taken: " ", notes: "", hasBack: 0, people: "Jean" },
    { title: "Lake", taken: "1941", notes: "", hasBack: 0 },
  ];
  const titles = (search) => findPrints(prints, search).map((p) => p.title);
  assert.deepEqual(titles({}), ["Fair 10", "Fair 2", "Lake"]);
  assert.deepEqual(titles({ query: " 1941  verm" }), ["Fair 10"]);
  assert.deepEqual(titles({ query: "JEAN" }), ["Fair 2"]);
  assert.deepEqual(titles({ filter: "paired" }), ["Fair 10"]);
  assert.deepEqual(titles({ filter: "undated" }), ["Fair 2"]);
  assert.deepEqual(titles({ sort: "title" }), ["Fair 2", "Fair 10", "Lake"]);
  assert.equal(prints[0].title, "Fair 10");
});

test("search ignores accents and how letters were composed, both ways", () => {
  const prints = [
    { title: "José at the café", taken: "", notes: "", people: "Zoë" },
    { title: "Jose\u0301".normalize("NFD"), taken: "", notes: "" },
    { title: "Jose", taken: "", notes: "Łódź, Grüße, O’Brien" },
  ];
  const count = (query) => findPrints(prints, { query }).length;
  for (const query of ["jose", "JOSÉ", "jose\u0301"])
    assert.equal(count(query), 3, query);
  for (const query of ["cafe", "zoe", "ZOE\u0308", "lodz", "grusse", "o'brien"])
    assert.equal(count(query), 1, query);
  assert.equal(count("josa"), 0);
});

test("a stopped server is named in plain words", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(api("prints"), {
    offline: true,
    message: /isn’t running/,
  });
  fetch.mock.mockImplementation(async () => new Response('{"prints'));
  await assert.rejects(api("prints"), { offline: true });
  fetch.mock.mockImplementation(async () => {
    throw new DOMException("Stopped", "AbortError");
  });
  await assert.rejects(api("prints"), { name: "AbortError" });
  await assert.rejects(openImage(new File([], "a.jpg")), /is empty/);
});

test("an untouched imported JPEG has a full frame without skipping replacement confirmation", async () => {
  const bytes = await readFile(new URL("../public/cover.jpg", import.meta.url));
  const file = new Blob([bytes], { type: "image/jpeg" });
  const edit = await savedEdit({ file }, file.slice(0));
  assert.deepEqual(edit, { corners: fullFrame, turns: 0, enhance: "natural" });
});

test("a scan remembers the edit that made it and stays a readable JPEG", async () => {
  const photo = await readFile(new URL("../public/cover.jpg", import.meta.url));
  const scan = new Blob([photo], { type: "image/jpeg" });
  const read = async (blob) => readStamp(Buffer.from(await blob.arrayBuffer()));
  const edit = {
    corners: [
      [0.1, 0.1],
      [0.9, 0.12],
      [0.9, 0.9],
      [0.1, 0.9],
    ],
    turns: 3,
    enhance: "restore",
    adjustments: { brightness: -12, sharpness: 30 },
  };
  assert.equal(await read(scan), undefined);
  const stamped = await stampScan(scan, edit);
  assert.deepEqual(await read(stamped), edit);
  const bytes = Buffer.from(await stamped.arrayBuffer());
  const added = bytes.length - photo.length;
  // JFIF stays first, and everything after the note is untouched.
  assert.ok(bytes.subarray(0, 20).equals(photo.subarray(0, 20)));
  assert.ok(bytes.subarray(20 + added).equals(photo.subarray(20)));
  for (const bad of [
    null,
    { ...edit, turns: 4 },
    { ...edit, enhance: "sepia" },
    { ...edit, corners: [] },
    { ...edit, adjustments: { brightness: 900 } },
  ])
    assert.equal(await read(await stampScan(scan, bad)), null);
});

test("bulk changes send each version, collect failures and never repeat a saved note", async () => {
  const prints = [1, 2, 3].map((n) => ({
    id: String(n),
    title: "Print " + n,
    taken: "",
    notes: n === 1 ? "First" : "",
    version: n,
  }));
  const sent = [];
  const send = async (path, body) => {
    sent.push([path, Object.fromEntries(body)]);
    if (body.get("id") !== "1") throw new Error("No reply");
    return { ...prints[0], notes: body.get("notes"), version: 2 };
  };
  const steps = [];
  const { changed, failed } = await changePrints(
    prints,
    "notes",
    "Box 4\nAttic",
    send,
    (n) => steps.push(n),
  );
  assert.deepEqual(steps, [1, 2, 3]);
  assert.equal(changed.length, 1);
  assert.deepEqual(
    sent.map(([, f]) => [f.version, f.notes, f.taken]),
    [
      ["1", "First\nBox 4\nAttic", ""],
      ["2", "Box 4\nAttic", ""],
      ["3", "Box 4\nAttic", ""],
    ],
  );
  // Print 2 was saved although its reply was lost. Print 3 changed elsewhere.
  const latest = [
    { ...prints[1], notes: "Box 4\r\nAttic", version: 3 },
    { ...prints[2], notes: "Other", version: 4 },
  ];
  const review = reviewFailures(failed, latest, "notes");
  assert.deepEqual(
    [review.saved, review.ready].map((list) => list.map((p) => p.id)),
    [["2"], ["3"]],
  );
  assert.equal(review.ready[0].version, 4);
  assert.equal(reviewFailures(failed, [], "notes").gone.length, 2);
  const trashed = latest.map((p) => ({ ...p, removed: 1 }));
  assert.equal(reviewFailures(failed, trashed, "trash").saved.length, 2);
  assert.equal(reviewFailures(failed, trashed, "date").gone.length, 2);
  const long = await changePrints(
    [{ ...prints[0], notes: "x".repeat(7999) }],
    "notes",
    "more",
    () => assert.fail("must not be sent"),
  );
  assert.match(long.failed[0].message, /8,000/);
  // A line break counts as two characters, as on the server.
  for (const lineBreak of ["\n", "\r\n"]) {
    assert.ok(!tooLong(("x" + lineBreak).repeat(2666) + "xx"));
    assert.ok(tooLong(("x" + lineBreak).repeat(2666) + "xxx"));
  }
});

test("restoring a selection reviews what is still in Trash, and a stopped server ends the run", async () => {
  const prints = ["1", "2", "3"].map((id) => ({ id, version: 2, removed: 1 }));
  const sent = [];
  const { failed } = await changePrints(
    prints,
    "restore",
    "",
    async (path, body) => {
      sent.push([path, body]);
      throw Object.assign(new Error("Not running"), { offline: true });
    },
  );
  assert.deepEqual(sent, [["prints/1/restore", "2"]]);
  assert.equal(failed.length, 3);
  const review = reviewFailures(
    failed,
    [{ ...prints[0], removed: 0 }, prints[1]],
    "restore",
  );
  assert.deepEqual(
    [review.saved, review.ready, review.gone].map((l) => l.map((p) => p.id)),
    [["1"], ["2"], ["3"]],
  );
});

test("faces follow a known crop and are listed as lost otherwise", () => {
  const face = (person, x) => ({
    person,
    descriptor: [x],
    box: { x, y: 0.4, width: 0.1, height: 0.1 },
  });
  const faces = [face("Jean", 0.1), face("Lee", 0.8)];
  const full = { corners: fullFrame, turns: 0 };
  assert.equal(facesAfterEdit(faces, full, { ...full }).kept, faces);
  const turned = facesAfterEdit(faces, full, { ...full, turns: 1 });
  assert.equal(turned.lost.length, 0);
  assert.ok(Math.abs(turned.kept[0].box.x - 0.5) < 1e-9);
  assert.ok(Math.abs(turned.kept[0].box.y - 0.1) < 1e-9);
  const half = {
    corners: [
      [0, 0],
      [0.5, 0],
      [0.5, 1],
      [0, 1],
    ],
    turns: 0,
  };
  const cut = facesAfterEdit(faces, full, half);
  assert.deepEqual(
    [cut.kept[0].person, cut.lost.map((f) => f.person)],
    ["Jean", ["Lee"]],
  );
  assert.equal(facesAfterEdit(faces, null, full).lost.length, 2);
});

test("earlier edits are recognized by size and picture", () => {
  const half = [
    [0, 0],
    [0.5, 0],
    [0.5, 1],
    [0, 1],
  ];
  assert.deepEqual(scanSize(1000, 600, fullFrame, 1), {
    width: 600,
    height: 1000,
  });
  assert.deepEqual(scanSize(1001, 601, half, 0), { width: 500, height: 600 });
  const big = scanSize(8000, 6000, fullFrame, 0);
  assert.ok(big.width * big.height <= 16000000);
  const picture = [0, 90, 200, 40].flatMap((v) => [v, v, v, 255]);
  const negative = picture.map((v, i) => (i % 4 === 3 ? 255 : 255 - v));
  const turned = [90, 40, 0, 200].flatMap((v) => [v, v, v, 255]);
  assert.ok(likeness(picture, negative) > 0.999);
  assert.ok(likeness(picture, turned) < 0.9);
});

test("saved photos carry details on fronts only, and a damaged write is caught", async () => {
  const photo = await readFile(new URL("../public/cover.jpg", import.meta.url));
  const print = {
    id,
    title: "Fair",
    taken: "July 4, 1941",
    notes: "Vermont",
    people: "Jean",
    hasBack: 1,
    version: 1,
  };
  const read = async () =>
    new Response(photo, { headers: { "Content-Type": "image/jpeg" } });
  const { blob } = await savePhotos([print], null, () => {}, read);
  const reader = new ZipReader(new BlobReader(blob), { useWebWorkers: false });
  for (const entry of await reader.getEntries()) {
    const bytes = Buffer.from(await entry.getData(new Uint8ArrayWriter()));
    if (entry.filename.endsWith("_Front.jpg")) {
      assert.match(bytes.toString("utf8"), /DateTimeOriginal>1941-07-04</);
      assert.match(bytes.toString("utf8"), /PersonInImage/);
    } else if (entry.filename.endsWith(".jpg"))
      assert.ok(bytes.equals(photo), entry.filename);
  }
  await reader.close();
  const root = (damage) => {
    const folder = () => {
      const files = new Map();
      return {
        keys: () => [],
        getDirectoryHandle: async (name) => {
          if (!files.has(name)) files.set(name, folder());
          return files.get(name);
        },
        getFileHandle: async (name) => ({
          createWritable: async () => ({
            write: async (data) =>
              files.set(name, damage && /Front/.test(name) ? read() : data),
            close: async () => {},
            abort: async () => {},
          }),
          getFile: async () => {
            const data = await files.get(name);
            return data instanceof Response ? data.blob() : data;
          },
        }),
      };
    };
    return folder();
  };
  await savePhotos([print], root(false), () => {}, read);
  // The plain scan without its details is not what was meant to be written.
  await assert.rejects(
    savePhotos([print], root(true), () => {}, read),
    /differs/,
  );
});
