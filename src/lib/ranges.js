// Inclusive integer ranges: [[from, to], ...], always kept sorted, merged and non-overlapping.
// All functions are pure (they return new arrays).

export function normalizeRanges(ranges = []) {
  const sorted = ranges
    .filter((r) => Array.isArray(r) && Number.isInteger(r[0]) && Number.isInteger(r[1]))
    .map(([a, b]) => (a <= b ? [a, b] : [b, a]))
    .sort((x, y) => x[0] - y[0])
  const out = []
  for (const [a, b] of sorted) {
    const last = out[out.length - 1]
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}

export const addRange = (ranges, from, to) => normalizeRanges([...ranges, [from, to]])

export function removeRange(ranges, from, to) {
  const [a, b] = from <= to ? [from, to] : [to, from]
  const out = []
  for (const [x, y] of normalizeRanges(ranges)) {
    if (y < a || x > b) out.push([x, y])
    else {
      if (x < a) out.push([x, a - 1])
      if (y > b) out.push([b + 1, y])
    }
  }
  return out
}

export const hasInRanges = (ranges, n) => ranges.some(([a, b]) => n >= a && n <= b)
export const countInRanges = (ranges) => ranges.reduce((sum, [a, b]) => sum + (b - a + 1), 0)
export const mergeRanges = (a = [], b = []) => normalizeRanges([...a, ...b])
