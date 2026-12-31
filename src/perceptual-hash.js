// 64-bit horizontal difference hash (9x8 box-averaged luminance grid -> 16 hex chars).
export function dHashFromRgba(data, width, height) {
  if (!width || !height || !data?.length) return "";
  const grid = new Float64Array(9 * 8);
  for (let gy = 0; gy < 8; gy++) {
    const y0 = Math.floor((gy * height) / 8);
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / 8));
    for (let gx = 0; gx < 9; gx++) {
      const x0 = Math.floor((gx * width) / 9);
      const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / 9));
      let sum = 0, count = 0;
      for (let y = y0; y < y1 && y < height; y++) {
        for (let x = x0; x < x1 && x < width; x++) {
          const i = (y * width + x) * 4;
          sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          count++;
        }
      }
      grid[gy * 9 + gx] = count ? sum / count : 0;
    }
  }
  let hex = "";
  let nibble = 0, bitCount = 0;
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      nibble = (nibble << 1) | (grid[gy * 9 + gx] > grid[gy * 9 + gx + 1] ? 1 : 0);
      if (++bitCount === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bitCount = 0;
      }
    }
  }
  return hex;
}

const pop4 = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
const validHash = (h) => typeof h === "string" && /^[0-9a-f]{16}$/i.test(h);

export function hammingDistance(a, b) {
  if (!validHash(a) || !validHash(b)) return Infinity;
  let dist = 0;
  for (let i = 0; i < 16; i++) {
    dist += pop4[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
  }
  return dist;
}

export function duplicateKeys(items, getKey, getHash, maxDistance = 5) {
  const hashed = items
    .map((item) => ({ key: getKey(item), hash: getHash(item) }))
    .filter((entry) => validHash(entry.hash));
  const flagged = new Set();
  // Group exact hashes in O(N) first, then compare distinct hashes.
  const byHash = new Map();
  for (const entry of hashed) {
    const h = entry.hash.toLowerCase();
    const list = byHash.get(h) || [];
    list.push(entry.key);
    byHash.set(h, list);
  }
  for (const keys of byHash.values()) {
    if (keys.length > 1) for (const k of keys) flagged.add(k);
  }
  if (maxDistance < 1) return flagged;
  // With at most d changed bits, at least one of d+1 disjoint blocks matches.
  const blocks = Math.min(16, Math.floor(maxDistance) + 1);
  const buckets = Array.from({ length: blocks }, () => new Map());
  for (const [hash, keys] of byHash) {
    const candidates = new Set();
    for (const [i, bucket] of buckets.entries()) {
      const part = maxDistance >= 16 ? "" : hash.slice(Math.floor(16*i/blocks), Math.floor(16*(i+1)/blocks));
      let previous = bucket.get(part);
      if (!previous) bucket.set(part, previous = []);
      for (const other of previous) candidates.add(other);
      previous.push(hash);
      if (maxDistance >= 16) break;
    }
    for (const other of candidates) {
      if (hammingDistance(hash, other) > maxDistance) continue;
      for (const key of keys) flagged.add(key);
      for (const key of byHash.get(other)) flagged.add(key);
    }
  }
  return flagged;
}
