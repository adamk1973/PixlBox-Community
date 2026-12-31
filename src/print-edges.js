// Find closed, four-sided outlines independently of the material at the frame edges.
const cross = (a, b, c) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function fourCorners(points) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  function half(ordered) {
    const hull = [];
    for (const p of ordered) {
      while (hull.length >= 2 && cross(hull.at(-2), hull.at(-1), p) <= 0)
        hull.pop();
      hull.push(p);
    }
    hull.pop();
    return hull;
  }
  const hull = half(points).concat(half(points.reverse()));
  if (hull.length < 4) return null;
  const area = (poly) =>
    Math.abs(
      poly.reduce(
        (s, p, i) => s + cross([0, 0], p, poly[(i + 1) % poly.length]),
        0,
      ),
    ) / 2;
  const hullArea = area(hull);
  while (hull.length > 4) {
    let least = Infinity,
      remove = 0;
    for (let i = 0; i < hull.length; i++) {
      const loss = Math.abs(
        cross(hull.at(i - 1), hull[i], hull[(i + 1) % hull.length]),
      );
      if (loss < least) {
        least = loss;
        remove = i;
      }
    }
    hull.splice(remove, 1);
  }
  const quadArea = area(hull);
  if (quadArea < hullArea * 0.92) return null;
  let start = 0;
  for (let i = 1; i < 4; i++)
    if (hull[i][0] + hull[i][1] < hull[start][0] + hull[start][1]) start = i;
  return {
    points: [...hull.slice(start), ...hull.slice(0, start)],
    area: quadArea,
  };
}

function edgeStrength(rgba, w, h) {
  const edges = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x,
        c = i * 4;
      let strength = 0;
      for (let k = c; k < c + 3; k++)
        strength = Math.max(
          strength,
          Math.abs(rgba[k - 4] - rgba[k + 4]),
          Math.abs(rgba[k - w * 4] - rgba[k + w * 4]),
        );
      edges[i] = strength;
    }
  return edges;
}

function boundaryScore(points, edges, w, h) {
  let total = 0;
  for (let i = 0; i < 4; i++) {
    const a = points[i],
      b = points[(i + 1) % 4],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      len = Math.hypot(dx, dy);
    if (len < Math.min(w, h) * 0.12) return 0;
    const nx = dy / len,
      ny = -dx / len;
    let supported = 0,
      quiet = 0;
    for (let j = 0; j < 32; j++) {
      const t = (j + 0.5) / 32,
        x = a[0] + dx * t,
        y = a[1] + dy * t;
      const sample = (d) => {
        const sx = Math.round(x + nx * d),
          sy = Math.round(y + ny * d);
        return sx < 0 || sx >= w || sy < 0 || sy >= h
          ? 255
          : edges[sy * w + sx];
      };
      if (
        Math.max(sample(-2), sample(-1), sample(0), sample(1), sample(2)) >= 9
      )
        supported++;
      if (Math.min(sample(5), sample(8)) < 19) quiet++;
    }
    if (supported < 19 || quiet < 15) return 0;
    total += (supported + quiet) / 64;
  }
  return total / 4;
}

export function findPrintCorners(rgba, w, h) {
  if (w < 16 || h < 16) return null;
  const edges = edgeStrength(rgba, w, h),
    queue = new Int32Array(w * h);
  let best = null,
    bestScore = 0;
  for (const threshold of [10, 26]) {
    const seen = new Uint8Array(w * h);
    // Bridge one-pixel gaps in faint borders. Only original edge pixels define the hull.
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (edges[i] >= threshold)
          for (let sy = -1; sy <= 1; sy++)
            seen.fill(1, i + sy * w - 1, i + sy * w + 2);
      }
    for (let seed = 0; seed < seen.length; seed++) {
      if (seen[seed] !== 1) continue;
      let head = 0,
        tail = 1,
        minX = w,
        maxX = 0,
        minY = h,
        maxY = 0;
      queue[0] = seed;
      seen[seed] = 2;
      while (head < tail) {
        const i = queue[head++],
          x = i % w,
          y = Math.floor(i / w);
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        if (x > 0 && seen[i - 1] === 1) {
          seen[i - 1] = 2;
          queue[tail++] = i - 1;
        }
        if (x < w - 1 && seen[i + 1] === 1) {
          seen[i + 1] = 2;
          queue[tail++] = i + 1;
        }
        if (y > 0 && seen[i - w] === 1) {
          seen[i - w] = 2;
          queue[tail++] = i - w;
        }
        if (y < h - 1 && seen[i + w] === 1) {
          seen[i + w] = 2;
          queue[tail++] = i + w;
        }
      }
      if (
        minX < 1 ||
        minY < 1 ||
        maxX > w - 2 ||
        maxY > h - 2 ||
        (maxX - minX) * (maxY - minY) < w * h * 0.07
      )
        continue;
      const left = new Int32Array(maxY - minY + 1).fill(w),
        right = new Int32Array(left.length).fill(-1);
      for (let j = 0; j < tail; j++) {
        const i = queue[j];
        if (edges[i] < threshold) continue;
        const y = Math.floor(i / w) - minY,
          x = i % w;
        left[y] = Math.min(left[y], x);
        right[y] = Math.max(right[y], x);
      }
      const outline = [];
      for (let y = 0; y < left.length; y++)
        if (right[y] >= 0)
          outline.push([left[y], y + minY], [right[y], y + minY]);
      const quad = fourCorners(outline);
      if (!quad || quad.area < w * h * 0.07) continue;
      const support = boundaryScore(quad.points, edges, w, h);
      const score = quad.area * support * support;
      if (score > bestScore) {
        bestScore = score;
        best = quad.points;
      }
    }
  }
  return best?.map(([x, y]) => [x / (w - 1), y / (h - 1)]) ?? null;
}

// A cast shadow can pull a corner away from the print. Fit each side to a
// continuous change in color across the still, then intersect adjacent sides.
export function refinePrintCorners(rgba, w, h, corners) {
  const points = corners.map(([x, y]) => [x * (w - 1), y * (h - 1)]);
  const lengths = points.map(([x, y], i) => {
    const end = points[(i + 1) % 4];
    return Math.hypot(end[0] - x, end[1] - y);
  });
  const shortSide = Math.min(...lengths);
  const radius = Math.min(20, Math.max(2, Math.ceil(shortSide * 0.055)));
  const sampleCount = 64;
  const lines = points.map(([x, y], i) => {
    const end = points[(i + 1) % 4];
    const dx = end[0] - x,
      dy = end[1] - y;
    const nx = -dy / lengths[i],
      ny = dx / lengths[i];
    const strength = new Float32Array(sampleCount * (2 * radius + 1));
    for (let j = 0; j < sampleCount; j++) {
      const t = (j + 0.5) / sampleCount;
      for (let offset = -radius; offset <= radius; offset++) {
        const sx = x + t * dx + offset * nx,
          sy = y + t * dy + offset * ny;
        const x1 = Math.round(sx - 1.5 * nx),
          y1 = Math.round(sy - 1.5 * ny);
        const x2 = Math.round(sx + 1.5 * nx),
          y2 = Math.round(sy + 1.5 * ny);
        if (
          Math.min(x1, x2) < 0 ||
          Math.max(x1, x2) >= w ||
          Math.min(y1, y2) < 0 ||
          Math.max(y1, y2) >= h
        )
          continue;
        const a = 4 * (y1 * w + x1),
          b = 4 * (y2 * w + x2);
        const change = Math.max(
          Math.abs(rgba[a] - rgba[b]),
          Math.abs(rgba[a + 1] - rgba[b + 1]),
          Math.abs(rgba[a + 2] - rgba[b + 2]),
        );
        strength[j * (2 * radius + 1) + offset + radius] = Math.min(
          change / 28,
          1,
        );
      }
    }
    let left = 0,
      right = 0,
      best = 0.55;
    for (let a = -radius; a <= radius; a++)
      for (let b = -radius; b <= radius; b++) {
        let support = 0;
        for (let j = 0; j < sampleCount; j++) {
          const offset = Math.round(a + ((b - a) * (j + 0.5)) / sampleCount);
          support += strength[j * (2 * radius + 1) + offset + radius];
        }
        const score =
          support / sampleCount -
          (0.065 * (Math.abs(a) + Math.abs(b))) / radius;
        if (score > best) {
          best = score;
          left = a;
          right = b;
        }
      }
    // Stay just inside soft or slightly bowed paper edges.
    const inset = Math.min(2.5, shortSide * 0.007);
    return [
      [x + (left + inset) * nx, y + (left + inset) * ny],
      [end[0] + (right + inset) * nx, end[1] + (right + inset) * ny],
    ];
  });
  return lines.map(([a, b], i) => {
    const [c, d] = lines[(i + 3) % 4];
    const denominator =
      (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
    if (Math.abs(denominator) < 1e-6) return corners[i];
    const t =
      ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) /
      denominator;
    return [
      (a[0] + t * (b[0] - a[0])) / (w - 1),
      (a[1] + t * (b[1] - a[1])) / (h - 1),
    ];
  });
}
