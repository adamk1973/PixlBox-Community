// Color edges vote for straight lines. Pair their intersections and require real
// edge support along every side, including both ends (Claude's print scanner).
export const linePreviewSize = 640;
const radians = Math.PI / 180;
const cos = Array.from({ length: 180 }, (_, i) => Math.cos(i * radians));
const sin = Array.from({ length: 180 }, (_, i) => Math.sin(i * radians));

function colorEdges(rgba, w, h) {
  const n = w * h;
  const horizontal = new Uint8Array(n * 3), smooth = new Uint8Array(n * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      for (let c = 0; c < 3; c++)
        horizontal[3 * p + c] = (rgba[4 * p - 4 + c] + 2 * rgba[4 * p + c] + rgba[4 * p + 4 + c]) >> 2;
    }
  }
  for (let p = w; p < n - w; p++) {
    for (let c = 0; c < 3; c++)
      smooth[3 * p + c] = (horizontal[3 * (p - w) + c] + 2 * horizontal[3 * p + c] + horizontal[3 * (p + w) + c]) >> 2;
  }

  const strength = new Uint32Array(n), direction = new Uint8Array(n);
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const p = y * w + x;
      let dx = 0, dy = 0, best = 0;
      for (let c = 0; c < 3; c++) {
        const gx = smooth[3 * (p + 1) + c] - smooth[3 * (p - 1) + c];
        const gy = smooth[3 * (p + w) + c] - smooth[3 * (p - w) + c];
        const m = gx * gx + gy * gy;
        if (m > best) { best = m; dx = gx; dy = gy; }
      }
      if (best >= 14 ** 2) {
        strength[p] = best;
        direction[p] = (Math.round(Math.atan2(dy, dx) / radians) + 180) % 180;
      }
    }
  }

  const points = [], support = new Uint8Array(n);
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const p = y * w + x;
      if (!strength[p]) continue;
      const d = direction[p];
      const step = d < 23 || d >= 158 ? 1 : d < 68 ? w + 1 : d < 113 ? w : w - 1;
      if (strength[p] < strength[p - step] || strength[p] <= strength[p + step]) continue;
      const bit = 1 << (Math.round(d / 22.5) % 8);
      for (let row = p - w; row <= p + w; row += w) {
        support[row - 1] |= bit;
        support[row] |= bit;
        support[row + 1] |= bit;
      }
      if (strength[p] >= 22 ** 2) points.push(p);
    }
  }
  return { points, direction, support, strength };
}

const dot = (a, b) => a.x * b.x + a.y * b.y;
function longLines(points, direction, strength, w, h) {
  const short = Math.min(w, h), offset = Math.ceil(Math.hypot(w, h) / 2) + 1;
  const bins = 2 * offset + 1, votes = new Uint16Array(180 * bins);
  const stride = Math.max(1, Math.ceil(points.length / 18000));
  for (let i = 0; i < points.length; i += stride) {
    const p = points[i], x = p % w, y = Math.floor(p / w);
    for (let delta = -12; delta <= 12; delta++) {
      const angle = (direction[p] + delta + 180) % 180;
      const bin = Math.round((x * cos[angle] + y * sin[angle]) / 2) + offset;
      votes[angle * bins + bin]++;
    }
  }

  const peaks = [], minimum = Math.max(7, short * 0.11 / stride);
  for (let angle = 0; angle < 180; angle++) {
    for (let bin = 1; bin < bins - 1; bin++) {
      const i = angle * bins + bin, count = votes[i];
      if (count >= minimum && count >= votes[i - 1] && count > votes[i + 1])
        peaks.push({ x: cos[angle], y: sin[angle], rho: 2 * (bin - offset), count });
    }
  }
  peaks.sort((a, b) => b.count - a.count);
  const lines = [];
  function duplicate(a) {
    return lines.some(b => {
      const projection = dot(a, b);
      if (Math.abs(projection) < cos[2]) return false;
      const distA = a.rho - (a.x * w + a.y * h) / 2;
      const distB = b.rho - (b.x * w + b.y * h) / 2;
      return Math.abs(distA - Math.sign(projection) * distB) < Math.max(2, short * 0.009);
    });
  }

  // Refit the quantized Hough peak to its supporting edge pixels.
  for (const peak of peaks.slice(0, 900)) {
    if (duplicate(peak)) continue;
    let count = 0, weight = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    for (let i = 0; i < points.length; i += stride) {
      const p = points[i], x = p % w, y = Math.floor(p / w);
      if (Math.abs(x * peak.x + y * peak.y - peak.rho) > 2.4) continue;
      const d = direction[p];
      if (Math.abs(peak.x * cos[d] + peak.y * sin[d]) < cos[28]) continue;
      // Weight the paper edge above weaker parallel lines in the picture.
      const v = Math.min(12, strength[p] / 500);
      count++;
      weight += v;
      sx += v * x; sy += v * y;
      sxx += v * x * x; syy += v * y * y; sxy += v * x * y;
    }
    if (count < minimum) continue;
    const angle = 0.5 * Math.atan2(2 * (sxy - sx * sy / weight), sxx - sx * sx / weight - syy + sy * sy / weight);
    const x = -Math.sin(angle), y = Math.cos(angle);
    const line = { x, y, rho: (x * sx + y * sy) / weight };
    if (!duplicate(line)) lines.push(line);
    if (lines.length === 40) break;
  }
  return lines;
}

function intersection(a, b) {
  const det = a.x * b.y - b.x * a.y;
  return [(a.rho * b.y - b.rho * a.y) / det, (a.x * b.rho - b.x * a.rho) / det];
}

// Compare the strips on either side of an edge. `steady` is how evenly the
// outside keeps its color, as a table does. `clear` is how much of the side has
// a visible step. `agree` is low when light and dark swap along the way, as on
// checked cloth.
function compareSides(a, b, rgba, w, h) {
  const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
  const nx = dy / length, ny = -dx / length;
  function color(t, from, to) {
    const sum = [0, 0, 0];
    let n = 0;
    for (let d = from; d !== to; d += Math.sign(to - from)) {
      const x = Math.round(a[0] + dx * t + nx * d), y = Math.round(a[1] + dy * t + ny * d);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const p = 4 * (y * w + x);
      for (let c = 0; c < 3; c++) sum[c] += rgba[p + c];
      n++;
    }
    return n > 2 ? sum.map(v => v / n) : null;
  }
  const difference = (p, q) => Math.max(...p.map((v, c) => Math.abs(v - q[c])));
  const outer = [], steps = [], mean = [0, 0, 0];
  for (let i = 0; i < 48; i++) {
    const t = (i + 0.5) / 48, outside = color(t, 4, 10), inside = color(t, -4, -10);
    if (!outside || !inside) continue;
    outer.push(outside);
    steps.push(difference(outside, inside));
    for (let c = 0; c < 3; c++) mean[c] += outside[c] - inside[c];
  }
  const n = outer.length;
  if (n < 36) return { steady: 0, clear: 0, agree: 1 };
  return {
    // Lamps and lens tint change a surface slowly, so compare near neighbors.
    steady: outer.filter((v, i) => i < 3 || difference(v, outer[i - 3]) < 26).length / n,
    clear: steps.filter(v => v > 24).length / n,
    agree: Math.max(...mean.map(Math.abs)) / Math.max(1, steps.reduce((x, y) => x + y)),
  };
}

// Grade 2 is a convincing paper edge, 1 is plausible beside three convincing
// ones, for example where lamp glare breaks up the table, and 0 is not an edge.
function sideScore(a, b, support, rgba, w, h) {
  const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
  const angle = (Math.round(Math.atan2(dx, -dy) / (22.5 * radians)) + 16) % 8;
  const bits = (1 << angle) | (1 << ((angle + 7) % 8)) | (1 << ((angle + 1) % 8));
  const edgeAt = (t, offset) => {
    const ox = Math.round(-dy / length * offset), oy = Math.round(dx / length * offset);
    const x = Math.min(w - 1, Math.max(0, Math.round(a[0] + dx * t))) + ox;
    const y = Math.min(h - 1, Math.max(0, Math.round(a[1] + dy * t))) + oy;
    return x >= 0 && y >= 0 && x < w && y < h && !!(support[y * w + x] & bits);
  };
  // Follow the side, letting the edge wander by up to `bow` pixels.
  function follow(bow) {
    let total = 0, first = 0, last = 0, gap = 0;
    for (let i = 0; i < 48; i++) {
      let found = false;
      for (let d = 0; d <= bow && !found; d++)
        found = edgeAt((i + 0.5) / 48, d) || edgeAt((i + 0.5) / 48, -d);
      if (found) {
        total++;
        if (i < 8) first++;
        if (i >= 40) last++;
        gap = 0;
      } else if (++gap > 7) return 0;
    }
    return 0.5 * total / 48 + 0.5 * Math.min(first, last) / 8 >= 0.76 ? total : 0;
  }
  const { steady, clear, agree } = compareSides(a, b, rgba, w, h);
  const surface = steady >= 0.85 && clear >= 0.7;
  const total = follow(0);
  if (total && (surface || agree >= 0.2)) {
    let outside = 0, inside = 0;
    for (let i = 0; i < 48; i++) {
      if (edgeAt((i + 0.5) / 48, 5)) outside++;
      if (edgeAt((i + 0.5) / 48, -5)) inside++;
    }
    // Uniformly busy texture can support almost any rectangle. A paper edge
    // must stand out from at least one neighboring strip.
    if (total - Math.min(inside, outside) >= 7) return { grade: 2, clear };
  }
  // Curled paper and lens distortion bend long sides slightly.
  if (clear < 0.7 || agree < 0.2 || !follow(3)) return { grade: 0 };
  return { grade: surface ? 2 : 1, clear };
}

function orderedCorners(q, w, h) {
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  if (cross(q[0], q[1], q[2]) < 0) q.reverse();
  let start = 0;
  for (let i = 1; i < 4; i++)
    if (q[i][0] + q[i][1] < q[start][0] + q[start][1]) start = i;
  const quad = Array.from({ length: 4 }, (_, i) => {
    const [x, y] = q[(start + i) % 4];
    return [Math.min(1, Math.max(0, x / (w - 1))), Math.min(1, Math.max(0, y / (h - 1)))];
  });
  return quad.every((p, i) => cross(p, quad[(i + 1) % 4], quad[(i + 2) % 4]) > 0.004) ? quad : null;
}

// Any separating edge keeps two neighboring sheets distinct. Allow a sliver
// of overlap for quantized edges shared by nearly touching prints.
function overlaps(a, b) {
  for (const polygon of [a, b]) {
    for (let i = 0; i < 4; i++) {
      const p = polygon[i], q = polygon[(i + 1) % 4];
      const nx = p[1] - q[1], ny = q[0] - p[0];
      const projected = v => nx * v[0] + ny * v[1];
      const av = a.map(projected), bv = b.map(projected);
      if (Math.min(Math.max(...av), Math.max(...bv)) - Math.max(Math.min(...av), Math.min(...bv)) <= 0.003 * Math.hypot(nx, ny))
        return false;
    }
  }
  return true;
}

// Input is RGBA canvas data, scaled to at most linePreviewSize on its long side.
export function findLinePrints(rgba, w, h, largestOnly = false) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || Math.min(w, h) < 24 ||
      Math.max(w, h) > linePreviewSize || rgba?.length !== 4 * w * h) return [];
  const { points, direction, support, strength } = colorEdges(rgba, w, h);
  if (points.length < 30) return [];
  const lines = longLines(points, direction, strength, w, h), pairs = [], candidates = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = lines[i], b = lines[j], normal = dot(a, b);
      if (Math.abs(normal) > cos[10] && Math.abs(a.rho - Math.sign(normal) * b.rho) > 0.15 * Math.min(w, h))
        pairs.push([a, b]);
    }
  }
  for (let i = 0; i < pairs.length; i++) {
    const [a, b] = pairs[i];
    for (let j = 0; j < i; j++) {
      const [c, d] = pairs[j];
      if (Math.abs(dot(a, c)) > sin[15]) continue;
      const q = [intersection(a, c), intersection(a, d), intersection(b, d), intersection(b, c)];
      if (q.some(([x, y]) => x < -1 || y < -1 || x > w || y > h)) continue;
      const sides = q.map((p, k) => Math.hypot(p[0] - q[(k+1)%4][0], p[1] - q[(k+1)%4][1]));
      if (Math.max(...sides) > 3 * Math.min(...sides)) continue;
      const area = Math.abs(q.reduce((sum, p, k) => sum + p[0] * q[(k+1)%4][1] - p[1] * q[(k+1)%4][0], 0)) / (2 * w * h);
      if (area < 0.03 || area > 0.9) continue;
      // Clockwise on screen, so each side's normal points off the print.
      if (q.reduce((sum, p, k) => sum + p[0] * q[(k+1)%4][1] - p[1] * q[(k+1)%4][0], 0) < 0) q.reverse();
      let weak = 0, contrast = 0;
      if (!q.every((p, k) => {
        const { grade, clear } = sideScore(p, q[(k+1)%4], support, rgba, w, h);
        contrast += clear / 4;
        return grade === 2 || (grade === 1 && ++weak === 1);
      })) continue;
      const quad = orderedCorners(q, w, h);
      // A grain line just outside the paper has table on both sides.
      if (quad) candidates.push({ score: area * (0.4 + contrast), quad });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  if (largestOnly) return candidates.length ? [candidates[0].quad] : [];
  const result = [];
  for (const { quad } of candidates)
    if (result.every(p => !overlaps(p, quad))) result.push(quad);
  const row = q => Math.round(10 * Math.min(...q.map(p => p[1])));
  const left = q => Math.min(...q.map(p => p[0]));
  return result.sort((a, b) => row(a) - row(b) || left(a) - left(b));
}
