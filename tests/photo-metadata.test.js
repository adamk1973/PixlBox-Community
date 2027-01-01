import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { addMetadata, exactDate } from "../src/photo-metadata.js";

const ns = "http://ns.adobe.com/xap/1.0/\0";
const plain = new Uint8Array(
  await readFile(new URL("../public/cover.jpg", import.meta.url)),
);

// A small reader that is independent of the writer.
function segments(bytes) {
  const list = [];
  let at = 2;
  while (bytes[at] === 0xff && bytes[at + 1] !== 0xda) {
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    list.push({
      marker: bytes[at + 1],
      data: bytes.subarray(at + 4, at + 2 + length),
    });
    at += 2 + length;
  }
  return { list, image: bytes.subarray(at) };
}
function packets(bytes) {
  return segments(bytes)
    .list.filter(
      ({ marker, data }) =>
        marker === 0xe1 &&
        Buffer.from(data.subarray(0, ns.length)).toString("latin1") === ns,
    )
    .map(({ data }) => Buffer.from(data.subarray(ns.length)).toString("utf8"));
}
const withSegment = (marker, data) =>
  new Uint8Array(
    Buffer.concat([
      plain.subarray(0, 2),
      Buffer.from([0xff, marker, (data.length + 2) >> 8, data.length + 2]),
      data,
      plain.subarray(2),
    ]),
  );

test("metadata is escaped, readable and leaves every image byte alone", () => {
  const before = Buffer.from(plain);
  const output = addMetadata(plain, {
    title: 'Fair & "Lake" <1978>',
    description: "Señor Ñandú 👋\nline two\u0000",
    keywords: ["Jo <Joe>", "Jo <Joe>", " "],
    people: ["Jo <Joe>", "Lee, Sue"],
    date: "July 4, 1978",
  });
  assert.deepEqual(Buffer.from(plain), before);
  const [xmp, ...rest] = packets(output);
  assert.equal(rest.length, 0);
  assert.match(xmp, /Fair &amp; &quot;Lake&quot; &lt;1978&gt;/);
  assert.match(xmp, /Señor Ñandú 👋\nline two<\/rdf:li>/);
  assert.match(
    xmp,
    /<dc:subject><rdf:Bag><rdf:li>Jo &lt;Joe&gt;<\/rdf:li><\/rdf:Bag>/,
  );
  assert.match(
    xmp,
    /PersonInImage><rdf:Bag><rdf:li>Jo &lt;Joe&gt;<\/rdf:li><rdf:li>Lee, Sue</,
  );
  assert.match(xmp, /<photoshop:DateCreated>1978-07-04</);
  assert.match(xmp, /<exif:DateTimeOriginal>1978-07-04</);
  // A date field that says it all does not need repeating in words.
  assert.doesNotMatch(xmp, /\u0000|Date: /);
  const [a, b] = [segments(plain), segments(output)];
  assert.ok(Buffer.from(a.image).equals(Buffer.from(b.image)));
  assert.equal(b.list.length, a.list.length + 1);
});

test("dates are written only as far as they are certain", () => {
  for (const [text, value] of [
    ["1978", "1978"],
    ["1978-07", "1978-07"],
    ["1978-07-04", "1978-07-04"],
    ["July 1978", "1978-07"],
    ["Sept. 1941", "1941-09"],
    ["4 July 1978", "1978-07-04"],
    ["12/26/1948", "1948-12-26"],
    ["26.12.1948", "1948-12-26"],
    ["7/4/1978", "1978"],
    ["5/5/1978", "1978-05-05"],
    ["Summer 1978", "1978"],
    ["February 30, 1978", ""],
    ["1978-13", ""],
    ["circa 1948", ""],
    ["1970s", ""],
    ["1958 or 1962", ""],
    ["'78", ""],
    ["7/4/78", ""],
    ["Smarch 1978", ""],
    ["2978", ""],
    ["", ""],
    [null, ""],
  ])
    assert.equal(exactDate(text), value, String(text));
  const read = (date) =>
    packets(addMetadata(plain, { date, description: "By the lake" }))[0];
  assert.match(read("circa 1948"), />Date: circa 1948\nBy the lake</);
  assert.doesNotMatch(read("circa 1948"), /DateTimeOriginal>/);
  assert.match(read("7/4/1978"), />Date: 7\/4\/1978\nBy the lake</);
  assert.match(read("1978"), />By the lake</);
});

test("old XMP is replaced, Exif stays first and long notes are cut to one segment", () => {
  const old = withSegment(0xe1, Buffer.from(ns + "<old/>", "latin1"));
  assert.equal(packets(old).length, 1);
  const replaced = packets(addMetadata(old, { title: "New" }));
  assert.equal(replaced.length, 1);
  assert.doesNotMatch(replaced[0], /<old\/>/);
  assert.equal(packets(addMetadata(addMetadata(old, {}), {})).length, 1);
  const exif = addMetadata(
    withSegment(0xe1, Buffer.from("Exif\0\0rest", "latin1")),
    { title: "New" },
  );
  const order = segments(exif).list.filter((s) => s.marker === 0xe1);
  assert.equal(
    Buffer.from(order[0].data.subarray(0, 4)).toString("latin1"),
    "Exif",
  );
  for (const letter of ["&", "é", "👋", "x"]) {
    const output = addMetadata(plain, {
      title: "Long",
      description: letter.repeat(70000),
      people: ["Jean"],
      date: "1941",
    });
    const [xmp] = packets(output);
    assert.ok(Buffer.byteLength(xmp) + ns.length + 2 <= 0xffff);
    assert.ok(Buffer.byteLength(xmp) > 65000);
    assert.match(xmp, /…<\/rdf:li>/);
    assert.match(xmp, /<\/x:xmpmeta>/);
    assert.match(xmp, /Jean/);
    assert.ok(!xmp.includes("\uFFFD"));
    assert.ok(
      Buffer.from(segments(output).image).equals(
        Buffer.from(segments(plain).image),
      ),
    );
  }
  const many = Array.from({ length: 5000 }, (_, i) => "Person & " + i);
  const [full] = packets(addMetadata(plain, { people: many, keywords: many }));
  assert.match(full, /Person &amp; 0</);
});

test("other files and broken JPEGs come back unchanged", () => {
  for (const bytes of [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]),
    new Uint8Array([]),
    new Uint8Array([0xff, 0xd8]),
    new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1]),
    new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 1, 2, 3, 4]),
  ])
    assert.equal(addMetadata(bytes, { title: "x" }), bytes);
});
