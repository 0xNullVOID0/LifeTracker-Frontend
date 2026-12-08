import type {BuienradarMeasurement} from '../types/buienradar.ts'
import type {RoomClimateMeasurement} from '../types/climate.ts'
import {climatePoints, maskEsp32Calibration} from './climateData.ts'
import {bucketSensorSeries, inferredGapLimit} from './series.ts'

export type ComparePoint = {
  t: number
  indoorTemp: number | null
  outdoorTemp: number | null
  indoorHumid: number | null
  outdoorHumid: number | null
}

export function buildCompareData(indoor: RoomClimateMeasurement[], outdoor: BuienradarMeasurement[], multiDay: boolean): ComparePoint[] {
  const indoorPoints = maskEsp32Calibration(climatePoints(indoor))
  const outdoorPoints = outdoor
    .map((row) => ({ t: new Date(row.timestamp).getTime(), temperature: row.temperature, humidity: row.humidity }))
    .filter((row) => Number.isFinite(row.t))
    .sort((a, b) => a.t - b.t)

  if (multiDay) {
    const inside = bucketSensorSeries(indoorPoints, ['temperature', 'humidity'])
    const outside = bucketSensorSeries(outdoorPoints, ['temperature', 'humidity'])
    const times = [...new Set([...inside.keys(), ...outside.keys()])].sort((a, b) => a - b)
    return times.map((t) => ({
      t,
      indoorTemp: inside.get(t)?.temperature ?? null,
      outdoorTemp: outside.get(t)?.temperature ?? null,
      indoorHumid: inside.get(t)?.humidity ?? null,
      outdoorHumid: outside.get(t)?.humidity ?? null,
    }))
  }

  // Align the minute indoor trace with the roughly ten-minute outdoor trace only within valid runs.
  const indoorGap = inferredGapLimit(indoorPoints)
  const outdoorGap = inferredGapLimit(outdoorPoints)
  const times = new Set<number>()
  for (const [points, limit] of [[indoorPoints, indoorGap], [outdoorPoints, outdoorGap]] as const) {
    for (let i = 0; i < points.length; i++) {
      const t = points[i].t
      times.add(t)
      if (i > 0 && t - points[i - 1].t > limit) times.add(points[i - 1].t + 1)
    }
  }

  return [...times].sort((a, b) => a - b).map((t) => ({
    t,
    indoorTemp: valueOnSeries(indoorPoints, 'temperature', t, indoorGap),
    indoorHumid: valueOnSeries(indoorPoints, 'humidity', t, indoorGap),
    outdoorTemp: valueOnSeries(outdoorPoints, 'temperature', t, outdoorGap),
    outdoorHumid: valueOnSeries(outdoorPoints, 'humidity', t, outdoorGap),
  }))
}

function valueOnSeries(points: { t: number; temperature: number | null; humidity: number | null }[],
                       key: 'temperature' | 'humidity', t: number, maxGap: number): number | null {
  if (points.length === 0 || t < points[0].t || t > points[points.length - 1].t) return null
  let lo = 0
  let hi = points.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (points[mid].t < t) lo = mid + 1
    else hi = mid
  }
  const right = points[lo]
  if (right.t === t) return right[key]
  if (lo === 0) return null
  const left = points[lo - 1]
  const leftValue = left[key]
  const rightValue = right[key]
  const span = right.t - left.t
  if (leftValue == null || rightValue == null || span > maxGap) return null
  return leftValue + (rightValue - leftValue) * (t - left.t) / span
}
