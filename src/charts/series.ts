// Median of a numeric array in place, expected O(n); the array must not be needed sorted afterwards.
function selectMedian(gaps: number[]): number {
  const target = Math.floor(gaps.length / 2)
  let lo = 0
  let hi = gaps.length - 1
  while (lo < hi) {
    const pivot = gaps[(lo + hi) >> 1]
    let i = lo
    let j = hi
    for (;;) {
      while (gaps[i] < pivot) i += 1
      while (gaps[j] > pivot) j -= 1
      if (i <= j) {
        const swap = gaps[i]
        gaps[i] = gaps[j]
        gaps[j] = swap
        i += 1
        j -= 1
      } else break
    }
    if (target <= j) hi = j
    else lo = i
  }
  return gaps[target]
}

export function inferredGapLimit(points: { t: number }[]): number {
  if (points.length < 3) return 15 * 60 * 1000
  const gaps: number[] = []
  for (let i = 1; i < points.length; i++) {
    const gap = points[i].t - points[i - 1].t
    if (gap > 0) gaps.push(gap)
  }
  const median = gaps.length > 0 ? selectMedian(gaps) : 5 * 60 * 1000
  return Math.max(median * 3, 10 * 60 * 1000)
}

export function breakLineGaps<T extends { t: number }>(points: T[], empty: (t: number) => T): T[] {
  if (points.length === 0) return points
  const limit = inferredGapLimit(points)
  const out: T[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    if (points[i].t - points[i - 1].t > limit) {
      out.push(empty(points[i - 1].t + 1))
    }
    out.push(points[i])
  }
  return out
}

const weekBucketMs = 15 * 60 * 1000

// Inputs are in timestamp order. Each source is bucketed independently on the same clock grid.
export function bucketSensorSeries<K extends string>(points: ({ t: number } & Record<K, number | null>)[],
                                                     keys: readonly K[], bucketMs = weekBucketMs) {
  const rows = new Map<number, Partial<Record<K, number | null>>>()
  const limit = inferredGapLimit(points)
  const bucketAt = (t: number) => Math.floor(t / bucketMs) * bucketMs

  for (const key of keys) {
    const sums = new Map<number, { sum: number; count: number }>()
    const breaks = new Set<number>()
    let previous: number | undefined
    for (const point of points) {
      const t = bucketAt(point.t)
      const value = point[key]
      if (previous !== undefined && point.t - previous > limit) {
        // Even an outage shorter than one bucket must break the rendered line.
        breaks.add(bucketAt(previous + (point.t - previous) / 2))
      }
      previous = point.t
      if (value == null || !Number.isFinite(value)) {
        // Calibration gaps are per field. Keep the break even in a partly observed bucket.
        breaks.add(t)
        continue
      }
      const bucket = sums.get(t) ?? { sum: 0, count: 0 }
      bucket.sum += value
      bucket.count += 1
      sums.set(t, bucket)
    }

    for (const [t, { sum, count }] of sums) {
      const row: Partial<Record<K, number | null>> = rows.get(t) ?? {}
      row[key] = sum / count
      rows.set(t, row)
    }
    for (const t of breaks) {
      const row: Partial<Record<K, number | null>> = rows.get(t) ?? {}
      row[key] = null
      rows.set(t, row)
    }
  }

  return rows
}
