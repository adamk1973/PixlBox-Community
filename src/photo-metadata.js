// Adds titles, names and dates to a JPEG as XMP, which photo viewers and
// libraries read. Pure and dependency-free. Pixel data is never touched.
const xmpHeader = ascii("http://ns.adobe.com/xap/1.0/\0");
const extendedHeader = ascii("http://ns.adobe.com/xmp/extension/\0");
const exifHeader = ascii("Exif\0\0");
// A segment length is two bytes and counts itself.
const packetLimit = 0xffff - 2 - xmpHeader.length;

function ascii(text) {
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

export function escapeXml(value) {
  return String(value ?? "")
    .replace(
      /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,
      "",
    )
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const monthList = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
function monthNumber(name) {
  const at = monthList.indexOf(name.slice(0, 3).toLowerCase());
  const full =
    /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)$/i;
  return full.test(name) ? at + 1 : 0;
}
function iso(year, month, day) {
  const y = Number(year),
    m = Number(month),
    d = Number(day);
  if (y < 1800 || y > new Date().getFullYear()) return "";
  if (month === undefined) return String(y);
  if (m < 1 || m > 12) return "";
  const short = y + "-" + String(m).padStart(2, "0");
  if (day === undefined) return short;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d >= 1 && d <= last ? short + "-" + String(d).padStart(2, "0") : "";
}

// Only the part of a date that is certain goes into the date field. "Summer
// 1978" and "7/4/1978" give a year. "circa 1948", "1958 or 1962" and "'78" give
// nothing. The caller keeps the written words in the description.
export function exactDate(date) {
  const text = (date ?? "").trim().replace(/\s+/g, " ");
  let m;
  if (
    (m = text.match(
      /^(?:spring|summer|autumn|fall|winter|christmas|easter|thanksgiving),? (\d{4})$/i,
    ))
  )
    return iso(m[1]);
  if ((m = text.match(/^(\d{4})(?:-(\d\d)(?:-(\d\d))?)?$/)))
    return iso(m[1], m[2], m[3]);
  if ((m = text.match(/^([a-z]+)\.?,? (\d{4})$/i)) && monthNumber(m[1]))
    return iso(m[2], monthNumber(m[1]));
  if (
    (m = text.match(/^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/i)) &&
    monthNumber(m[1])
  )
    return iso(m[3], monthNumber(m[1]), m[2]);
  if (
    (m = text.match(/^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)\.?,? (\d{4})$/i)) &&
    monthNumber(m[2])
  )
    return iso(m[3], monthNumber(m[2]), m[1]);
  if ((m = text.match(/^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/))) {
    const [, a, , b, year] = m;
    // Month and day order differs by country. Equal numbers read the same.
    if (Number(a) > 12 || a === b) return iso(year, b, a);
    if (Number(b) > 12) return iso(year, a, b);
    return iso(year, a, b) && iso(year);
  }
  return "";
}

function packet({ title, description, keywords, people, date }) {
  const text = (tag, value) =>
    value
      ? `<${tag}><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(value)}</rdf:li></rdf:Alt></${tag}>`
      : "";
  const bag = (tag, values) =>
    values.length
      ? `<${tag}><rdf:Bag>${values.map((v) => `<rdf:li>${escapeXml(v)}</rdf:li>`).join("")}</rdf:Bag></${tag}>`
      : "";
  return new TextEncoder().encode(
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n' +
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
      '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">' +
      text("dc:title", title) +
      text("dc:description", description) +
      bag("dc:subject", keywords) +
      bag("Iptc4xmpExt:PersonInImage", people) +
      (date
        ? `<photoshop:DateCreated>${date}</photoshop:DateCreated><exif:DateTimeOriginal>${date}</exif:DateTimeOriginal>`
        : "") +
      '</rdf:Description></rdf:RDF></x:xmpmeta>\n<?xpacket end="w"?>',
  );
}

// One segment holds 64 KB. Long notes lose their end first, then lists do.
function fittedPacket(fields) {
  const fits = (candidate) => {
    const bytes = packet(candidate);
    return bytes.length <= packetLimit ? bytes : null;
  };
  let bytes = fits(fields);
  if (bytes) return bytes;
  const letters = Array.from(fields.description);
  const shortened = (count) => ({
    ...fields,
    description: count ? letters.slice(0, count).join("") + "…" : "",
  });
  let low = 0,
    high = letters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(shortened(middle))) low = middle;
    else high = middle - 1;
  }
  fields = shortened(low);
  const fewer = (names) => names.slice(0, Math.floor(names.length * 0.9));
  while (!(bytes = fits(fields))) {
    if (fields.keywords.length)
      fields = { ...fields, keywords: fewer(fields.keywords) };
    else if (fields.people.length)
      fields = { ...fields, people: fewer(fields.people) };
    else fields = { ...fields, title: fields.title.slice(0, 160) };
  }
  return bytes;
}

const startsWith = (bytes, header, at) =>
  header.every((byte, i) => bytes[at + i] === byte);

export function addMetadata(
  jpeg,
  { title = "", description = "", keywords = [], people = [], date = "" } = {},
) {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
  const kept = [];
  let at = 2,
    insert = 0;
  for (;;) {
    while (jpeg[at] === 0xff && jpeg[at + 1] === 0xff) at++;
    const marker = jpeg[at + 1];
    // Stop at the first segment that is not an application or comment block.
    // Everything from there on, including the image, is copied as it is.
    if (
      jpeg[at] !== 0xff ||
      !((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe)
    )
      break;
    const end = at + 2 + (jpeg[at + 2] << 8) + jpeg[at + 3];
    if (!(end > at + 3 && end < jpeg.length)) return jpeg;
    const old =
      marker === 0xe1 &&
      (startsWith(jpeg, xmpHeader, at + 4) ||
        startsWith(jpeg, extendedHeader, at + 4));
    if (!old) {
      kept.push(jpeg.subarray(at, end));
      // JFIF and Exif readers expect their own block first.
      if (
        marker === 0xe0 ||
        (marker === 0xe1 && startsWith(jpeg, exifHeader, at + 4))
      )
        insert = kept.length;
    }
    at = end;
  }
  if (jpeg[at] !== 0xff) return jpeg;
  const clean = (value) => String(value ?? "").trim();
  const list = (values) => [...new Set(values.map(clean).filter(Boolean))];
  const written = clean(date);
  const exact = exactDate(written);
  const covered = exact.length > 4 || exact === written;
  const body = fittedPacket({
    title: clean(title),
    // Keep the family's own wording whenever the date field cannot hold it.
    description: [!covered && written && "Date: " + written, clean(description)]
      .filter(Boolean)
      .join("\n"),
    keywords: list(keywords),
    people: list(people),
    date: exact,
  });
  const length = body.length + xmpHeader.length + 2;
  const segment = new Uint8Array(length + 2);
  segment.set([0xff, 0xe1, length >> 8, length & 0xff]);
  segment.set(xmpHeader, 4);
  segment.set(body, 4 + xmpHeader.length);
  kept.splice(insert, 0, segment);
  const parts = [jpeg.subarray(0, 2), ...kept, jpeg.subarray(at)];
  const output = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
