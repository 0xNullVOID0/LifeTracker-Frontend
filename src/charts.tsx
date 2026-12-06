import {useEffect, useState} from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {memoOne, memoTwo} from './dataCache.ts'
import {formatTimeInZone, toIsoDate} from './dates.ts'
import type {BuienradarMeasurement} from './types/buienradar.ts'
import type {RoomClimateMeasurement} from './types/climate.ts'
import type {DailySleep, GarminDay, HeartRateSample} from './types/garmin.ts'

function useChartColors() {
  const [dark, setDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  )

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setDark(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  return {
    text: dark ? '#b7b3be' : '#5c5666',
    line: dark ? '#d4c4ea' : '#3d2b56',
    grid: dark ? '#2e303a' : '#e5e4e7',
    deep: dark ? '#7c6b9a' : '#3d2b56',
    light: dark ? '#b7a4d4' : '#6b5288',
    rem: dark ? '#d4c4ea' : '#9b87b5',
    awake: dark ? '#f97066' : '#b42318',
    sleepBand: dark ? 'rgba(126, 184, 224, 0.18)' : 'rgba(42, 111, 151, 0.14)',
    avgLine: dark ? '#7eb8e0' : '#2a6f97',
  }
}

const averageWindowMs = 40 * 60 * 1000

// points must be sorted ascending by t
function rollingAverage(points: { t: number; bpm: number }[]): number[] {
  const half = averageWindowMs / 2
  const out = new Array<number>(points.length)
  let lo = 0
  let hi = -1
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const center = points[i].t
    while (hi + 1 < points.length && points[hi + 1].t <= center + half) {
      hi += 1
      sum += points[hi].bpm
    }
    while (lo <= hi && points[lo].t < center - half) {
      sum -= points[lo].bpm
      lo += 1
    }
    out[i] = lo <= hi ? sum / (hi - lo + 1) : points[i].bpm
  }
  return out
}

export type SleepWindow = { start: number; end: number }

function sleepRangesFromSamples(samples: { t: number; sleeping: boolean }[]): SleepWindow[] {
  const ranges: SleepWindow[] = []
  let start: number | null = null
  for (const sample of samples) {
    if (sample.sleeping && start === null) start = sample.t
    if (!sample.sleeping && start !== null) {
      ranges.push({ start, end: sample.t })
      start = null
    }
  }
  if (start !== null && samples.length > 0) {
    ranges.push({ start, end: samples[samples.length - 1].t })
  }
  return ranges
}

function formatTickTime(value: number): string {
  return new Date(value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
}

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

function inferredGapLimit(points: { t: number }[]): number {
  if (points.length < 3) return 15 * 60 * 1000
  const gaps: number[] = []
  for (let i = 1; i < points.length; i++) {
    const gap = points[i].t - points[i - 1].t
    if (gap > 0) gaps.push(gap)
  }
  const median = gaps.length > 0 ? selectMedian(gaps) : 5 * 60 * 1000
  return Math.max(median * 3, 10 * 60 * 1000)
}

function breakLineGaps<T extends { t: number }>(points: T[], empty: (t: number) => T): T[] {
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

function formatTickDate(value: string): string {
  return value.slice(5)
}

function formatDayStamp(value: number): string {
  return new Date(value).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'numeric' })
}

// Local midnight ticks for a multi day x-axis, stepping by calendar day (not a fixed 24h) keeps the ticks on midnight across DST changes
function localDayTicks(points: { t: number }[]): number[] {
  if (points.length === 0) return []
  const ticks: number[] = []
  const cursor = new Date(points[0].t)
  cursor.setHours(0, 0, 0, 0)
  const last = points[points.length - 1].t
  while (cursor.getTime() <= last) {
    ticks.push(cursor.getTime())
    cursor.setDate(cursor.getDate() + 1)
  }
  return ticks
}

function formatPointStamp(value: number, multiDay: boolean): string {
  if (!multiDay) return formatTickTime(value)
  return `${formatDayStamp(value)} ${formatTickTime(value)}`
}

// Average consecutive points into fixed time buckets 
// Non numeric fields keep a null when the bucket has no value, so line gaps still break 
// Used to thin the minute resolution sensor series down for a week view
function bucketByInterval<T extends { t: number }>(points: T[], bucketMs: number): T[] {
  if (points.length === 0) return points
  const out: T[] = []
  let bucket: T[] = []
  let bucketStart = points[0].t

  const flush = () => {
    if (bucket.length === 0) return
    const keys = Object.keys(bucket[0]) as (keyof T)[]
    const row = { t: bucketStart } as Record<string, number | null>
    for (const key of keys) {
      if (key === 't') continue
      const numbers = bucket
        .map((point) => point[key] as unknown)
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
      row[key as string] = numbers.length > 0 ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null
    }
    out.push(row as T)
    bucket = []
  }

  for (const point of points) {
    if (point.t - bucketStart >= bucketMs) {
      flush()
      bucketStart = point.t
    }
    bucket.push(point)
  }
  flush()
  return out
}

export function HeartRateChart({
  samples,
  sleepWindows = [],
  multiDay = false,
  title = 'BPM',
  onSelect,
}: {
  samples: HeartRateSample[]
  sleepWindows?: SleepWindow[]
  multiDay?: boolean
  title?: string
  onSelect?: (iso: string) => void
}) {
  const colors = useChartColors()
  const data = memoOne(samples, () => {
    const sorted = samples
      .map((sample) => ({
        t: new Date(sample.timestamp).getTime(),
        sleeping: sample.sleeping,
        bpm: sample.bpm,
      }))
      .filter((sample) => Number.isFinite(sample.t) && Number.isFinite(sample.bpm))
      .sort((a, b) => a.t - b.t)
    const averages = rollingAverage(sorted)
    return breakLineGaps(
      sorted.map((sample, index) => ({
        ...sample,
        bpm: sample.bpm as number | null,
        avg: (Math.round(averages[index] * 10) / 10) as number | null,
      })),
      (t) => ({ t, sleeping: false, bpm: null, avg: null }),
    )
  })
  if (data.length === 0) {
    return (
      <section className="card chart-card">
        <h2>{title}</h2>
        <p className="empty">No heart rate data for this period.</p>
      </section>
    )
  }
  const bpms = data.map((sample) => sample.bpm).filter((bpm): bpm is number => bpm != null)
  const yMin = Math.max(0, Math.min(...bpms) - 4)
  const yMax = Math.max(...bpms) + 4
  const tMin = data[0].t
  const tMax = data[data.length - 1].t
  const overlapping = sleepWindows.filter((band) => tMin != null && tMax != null && band.end > tMin && band.start < tMax)
  const bands = overlapping.length > 0 ? overlapping : sleepRangesFromSamples(data)

  // In multi-day ranges day boundaries replace the time ticks; the line colors stay the same as the day view.
  const dayTicks: number[] = []
  if (multiDay && tMin != null && tMax != null) {
    const day = 24 * 60 * 60 * 1000
    const first = new Date(tMin)
    first.setHours(0, 0, 0, 0)
    for (let t = first.getTime(); t <= tMax; t += day) dayTicks.push(t)
  }

  const tickFormatter = multiDay
    ? (value: number) => formatDayStamp(value)
    : formatTickTime

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <p className="chart-legend">
        <span className="swatch sleep" /> Sleep
        <span className="swatch avg" /> Average
      </p>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            onClick={(state) => {
              const payload = state as { activeLabel?: number | string } | undefined
              const label = payload?.activeLabel
              if (label == null || !onSelect) return
              onSelect(toIsoDate(new Date(Number(label))))
            }}
          >
            {bands.map((band) => (
              <ReferenceArea
                key={`${band.start}-${band.end}`}
                x1={band.start}
                x2={band.end}
                fill={colors.sleepBand}
                ifOverflow="hidden"
              />
            ))}
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="t"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={tickFormatter}
              ticks={multiDay ? dayTicks : undefined}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
            />
            <YAxis
              domain={[yMin, yMax]}
              allowDecimals={false}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={40}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload?.[0]) return null
                const row = payload[0].payload as { sleeping?: boolean; bpm?: number | null; avg?: number | null }
                if (row.bpm == null && row.avg == null) return null
                const stamp = multiDay ? formatDayStamp(Number(label)) : formatTickTime(Number(label))
                return (
                  <div className="chart-tooltip">
                    <div>{stamp}</div>
                    {row.bpm != null ? (
                      <div>
                        {row.bpm} BPM{row.sleeping ? ' · sleep' : ''}
                      </div>
                    ) : null}
                    {row.avg != null ? <div>Avg {row.avg}</div> : null}
                  </div>
                )
              }}
            />
            <Line type="linear" dataKey="bpm" stroke={colors.line} dot={false} strokeWidth={1.25} connectNulls={false} isAnimationActive={false} />
            <Line type="linear" dataKey="avg" stroke={colors.avgLine} dot={false} strokeWidth={2} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export function HeartRateTrendChart({ days, title = 'Heart rate trend' }: { days: GarminDay[]; title?: string }) {
  const colors = useChartColors()
  const data = memoOne(days, () =>
    days
      .flatMap((day) =>
        day.heartRate
          ? [{ date: day.date, resting: day.heartRate.restingRate, min: day.heartRate.min, max: day.heartRate.max }]
          : [],
      )
      .sort((a, b) => a.date.localeCompare(b.date)),
  )

  if (data.length === 0) {
    return (
      <section className="card chart-card">
        <h2>{title}</h2>
        <p className="empty">No heart rate data for this period.</p>
      </section>
    )
  }

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <p className="chart-legend">
        <span className="swatch" style={{ background: colors.line }} /> Resting
        <span className="swatch" style={{ background: colors.deep }} /> Min
        <span className="swatch awake" /> Max
      </p>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis dataKey="date" tickFormatter={formatTickDate} stroke={colors.text} tick={{ fill: colors.text, fontSize: 12 }} />
            <YAxis
              domain={[(min: number) => Math.max(0, Math.floor(min - 4)), (max: number) => Math.ceil(max + 4)]}
              allowDecimals={false}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={40}
            />
            <Tooltip />
            <Line type="monotone" dataKey="resting" name="Resting" stroke={colors.line} dot={{ r: 3 }} strokeWidth={2} />
            <Line type="monotone" dataKey="min" name="Min" stroke={colors.deep} dot={{ r: 2 }} strokeWidth={1.5} />
            <Line type="monotone" dataKey="max" name="Max" stroke={colors.awake} dot={{ r: 2 }} strokeWidth={1.5} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export function SleepWeekChart({
  nights,
  selected,
  onSelect,
  title = 'Sleep week',
}: {
  nights: { date: string; sleep: DailySleep | null }[]
  selected?: string
  onSelect: (date: string) => void
  title?: string
}) {
  const colors = useChartColors()
  const data = memoOne(nights, () =>
    nights.map((night) => ({
      date: night.date,
      awake: (night.sleep?.awakeSleepSeconds ?? 0) / 3600,
      light: (night.sleep?.lightSleepSeconds ?? 0) / 3600,
      rem: (night.sleep?.remSleepSeconds ?? 0) / 3600,
      deep: (night.sleep?.deepSleepSeconds ?? 0) / 3600,
      total: (night.sleep?.sleepTimeSeconds ?? 0) / 3600,
    })),
  )
  const hasSleep = nights.some((night) => night.sleep)

  if (!hasSleep) {
    return (
      <section className="card chart-card">
        <h2>{title}</h2>
        <p className="empty">No sleep data for this period.</p>
      </section>
    )
  }

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <p className="chart-legend">
        <span className="swatch" style={{ background: colors.deep }} /> Deep
        <span className="swatch" style={{ background: colors.light }} /> Light
        <span className="swatch" style={{ background: colors.rem }} /> REM
        <span className="swatch" style={{ background: colors.awake }} /> Awake
      </p>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            onClick={(state) => {
              const payload = state as { activeLabel?: string } | undefined
              if (payload?.activeLabel) onSelect(payload.activeLabel)
            }}
          >
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis dataKey="date" tickFormatter={formatTickDate} stroke={colors.text} tick={{ fill: colors.text, fontSize: 12 }} />
            <YAxis unit="h" stroke={colors.text} tick={{ fill: colors.text, fontSize: 12 }} width={36} />
            <Tooltip
              cursor={false}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null
                const total = Number(payload[0]?.payload?.total ?? 0)
                return (
                  <div style={{ background: '#fff', border: '1px solid #ccc', borderRadius: 3, padding: 10, fontSize: 12, color: '#545454' }}>
                    <div>{String(label)}</div>
                    {payload.map((entry) => (
                      <div key={String(entry.dataKey)} style={{ color: entry.color }}>
                        {String(entry.name)} : {Number(entry.value ?? 0).toFixed(1)}h
                      </div>
                    ))}
                    <div style={{ fontWeight: 600, color: '#545454', marginTop: 4 }}>
                      Total : {total.toFixed(1)}h
                    </div>
                  </div>
                )
              }}
            />
            <Bar dataKey="deep" stackId="s" fill={colors.deep} name="Deep" cursor="pointer" />
            <Bar dataKey="light" stackId="s" fill={colors.light} name="Light" cursor="pointer" />
            <Bar dataKey="rem" stackId="s" fill={colors.rem} name="REM" cursor="pointer" />
            <Bar dataKey="awake" stackId="s" fill={colors.awake} name="Awake" cursor="pointer" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {selected ? <p className="chart-legend">Selected {selected}</p> : null}
    </section>
  )
}

export function SleepStagesChart({ sleep }: { sleep: DailySleep }) {
  const colors = useChartColors()
  const data = memoOne(sleep, () => [
    {
      name: 'Stages',
      deep: sleep.deepSleepSeconds / 3600,
      light: sleep.lightSleepSeconds / 3600,
      rem: sleep.remSleepSeconds / 3600,
      awake: sleep.awakeSleepSeconds / 3600,
    },
  ])

  return (
    <section className="card chart-card">
      <h2>Sleep stages</h2>
      <div className="chart chart-short">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
            <XAxis type="number" unit="h" stroke={colors.text} tick={{ fill: colors.text, fontSize: 12 }} />
            <YAxis type="category" dataKey="name" hide />
            <Tooltip
              formatter={(value, name) => [`${Number(value ?? 0).toFixed(1)}h`, String(name)]}
            />
            <Bar dataKey="deep" stackId="s" fill={colors.deep} name="Deep" />
            <Bar dataKey="light" stackId="s" fill={colors.light} name="Light" />
            <Bar dataKey="rem" stackId="s" fill={colors.rem} name="REM" />
            <Bar dataKey="awake" stackId="s" fill={colors.awake} name="Awake" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export function StressTrendChart({ days }: { days: GarminDay[] }) {
  const colors = useChartColors()
  const data = memoOne(days, () =>
    days
      .flatMap((day) =>
        day.stress ? [{ date: day.date, average: day.stress.average, max: day.stress.max }] : [],
      )
      .sort((a, b) => a.date.localeCompare(b.date)),
  )

  if (data.length === 0) return null

  return (
    <section className="card chart-card">
      <h2>Stress trend</h2>
      <p className="chart-legend">
        <span className="swatch stress-avg" /> Average
        <span className="swatch stress-max" /> Max
      </p>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis dataKey="date" tickFormatter={formatTickDate} stroke={colors.text} tick={{ fill: colors.text, fontSize: 12 }} />
            <YAxis
              domain={[(min: number) => Math.max(0, Math.floor(min - 4)), (max: number) => Math.ceil(max + 4)]}
              allowDecimals={false}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={40}
            />
            <Tooltip />
            <Line type="monotone" dataKey="average" stroke={colors.line} dot={{ r: 3 }} strokeWidth={2} />
            <Line type="monotone" dataKey="max" stroke={colors.awake} dot={{ r: 3 }} strokeWidth={1.5} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

type ClimatePoint = { t: number; temperature: number | null; humidity: number | null; co2: number | null }

const tempSettleMs = 5 * 60 * 1000
const humidSettleMs = 11 * 60 * 1000

function maskEsp32Calibration(points: ClimatePoint[]): ClimatePoint[] {
  if (points.length < 2) return points
  const gapLimit = inferredGapLimit(points)
  const resumes: number[] = []

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]
    const cur = points[i]
    const gap = cur.t - prev.t
    const close = gap <= gapLimit
    const tempJump =
      close &&
      prev.temperature != null &&
      cur.temperature != null &&
      Math.abs(cur.temperature - prev.temperature) >= 2.5
    const humidJump =
      close &&
      prev.humidity != null &&
      cur.humidity != null &&
      Math.abs(cur.humidity - prev.humidity) >= 10
    if (gap > gapLimit || tempJump || humidJump) resumes.push(cur.t)
  }

  if (resumes.length === 0) return points

  return points.map((point) => {
    let temperature = point.temperature
    let humidity = point.humidity
    for (const start of resumes) {
      if (point.t >= start && point.t < start + tempSettleMs) temperature = null
      if (point.t >= start && point.t < start + humidSettleMs) humidity = null
    }
    return { ...point, temperature, humidity }
  })
}

export function RoomClimateCharts({ measurements, multiDay = false }: { measurements: RoomClimateMeasurement[]; multiDay?: boolean }) {
  const colors = useChartColors()
  const data = memoOne(measurements, (): ClimatePoint[] => {
    const empty = (t: number): ClimatePoint => ({ t, temperature: null, humidity: null, co2: null })
    const points: ClimatePoint[] = measurements
      .map((row) => ({
        t: new Date(row.timestamp).getTime(),
        temperature: row.temperature,
        humidity: row.humidity,
        co2: row.cO2,
      }))
      .filter((row) => Number.isFinite(row.t))
      .sort((a, b) => a.t - b.t)
      
    // Week view thins minute buckets to 15 minutes and skips the minute scale
    // calibration masking (which assumes per sample resolution).
    if (multiDay) return breakLineGaps(bucketByInterval(points, 15 * 60 * 1000), empty)
    return breakLineGaps(maskEsp32Calibration(points), empty)
  })

  if (data.length === 0) return null

  return (
    <>
      <ClimateSeries title="CO₂" data={data} dataKey="co2" unit=" ppm" stroke={colors.avgLine} colors={colors} scale="co2" multiDay={multiDay} />
      <ClimateSeries
        title="Temperature"
        data={data}
        dataKey="temperature"
        unit="°C"
        stroke={colors.line}
        colors={colors}
        scale="decimal"
        multiDay={multiDay}
      />
      <ClimateSeries
        title="Humidity"
        data={data}
        dataKey="humidity"
        unit="%"
        stroke={colors.deep}
        colors={colors}
        scale="decimal"
        multiDay={multiDay}
      />
    </>
  )
}

function niceStep(span: number, scale: 'co2' | 'decimal'): number {
  if (scale === 'co2') {
    if (span <= 150) return 50
    if (span <= 400) return 100
    return 200
  }
  if (span <= 2) return 0.5
  if (span <= 8) return 1
  return 2
}

function snapDomain(min: number, max: number, step: number, floor = 0): [number, number] {
  const lo = Math.max(floor, Math.floor(min / step) * step)
  const hi = Math.ceil(max / step) * step
  if (lo === hi) return [Math.max(floor, lo - step), hi + step]
  return [lo, hi]
}

function axisTicks(lo: number, hi: number, step: number): number[] {
  const ticks: number[] = []
  const start = Math.round(lo / step) * step
  for (let value = start; value <= hi + step / 2; value += step) {
    ticks.push(Math.round(value / step) * step)
  }
  return ticks
}

function formatClimateTick(value: number, scale: 'co2' | 'decimal'): string {
  if (scale === 'co2') return String(Math.round(value))
  return value.toFixed(1)
}

type NumericPoint = { t: number } & Record<string, number | null>

function ClimateSeries({
  title,
  data,
  dataKey,
  unit,
  stroke,
  colors,
  scale,
  multiDay = false,
}: {
  title: string
  data: NumericPoint[]
  dataKey: string
  unit: string
  stroke: string
  colors: ReturnType<typeof useChartColors>
  scale: 'co2' | 'decimal'
  multiDay?: boolean
}) {
  const values = data.map((row) => row[dataKey]).filter((value): value is number => value != null)
  if (values.length === 0) return null
  const span = Math.max(...values) - Math.min(...values)
  const step = niceStep(span, scale)
  const [yMin, yMax] = snapDomain(Math.min(...values), Math.max(...values), step, scale === 'co2' ? 0 : -Infinity)
  const ticks = axisTicks(yMin, yMax, step)
  const dayTicks = multiDay ? localDayTicks(data) : undefined

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="t"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(value) => (multiDay ? formatDayStamp(Number(value)) : formatTimeInZone(Number(value)))}
              ticks={dayTicks}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
            />
            <YAxis
              domain={[yMin, yMax]}
              ticks={ticks}
              allowDecimals={scale !== 'co2'}
              tickFormatter={(value) => formatClimateTick(Number(value), scale)}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={scale === 'co2' ? 40 : 44}
            />
            <Tooltip
              labelFormatter={(value) => formatPointStamp(Number(value), multiDay)}
              formatter={(value) => [`${formatClimateTick(Number(value ?? 0), scale)}${unit}`, title]}
            />
            <Line
              type="linear"
              dataKey={dataKey}
              stroke={stroke}
              dot={false}
              strokeWidth={1.5}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

type ComparePoint = {
  t: number
  indoorTemp: number | null
  outdoorTemp: number | null
  indoorHumid: number | null
  outdoorHumid: number | null
}

function buildCompareData(indoor: RoomClimateMeasurement[], outdoor: BuienradarMeasurement[]): ComparePoint[] {
  const indoorPoints = maskEsp32Calibration(
    indoor
      .map((row) => ({
        t: new Date(row.timestamp).getTime(),
        temperature: row.temperature,
        humidity: row.humidity,
        co2: row.cO2,
      }))
      .filter((row) => Number.isFinite(row.t))
      .sort((a, b) => a.t - b.t),
  )
  const outdoorPoints = outdoor
    .map((row) => ({
      t: new Date(row.timestamp).getTime(),
      temperature: row.temperature,
      humidity: row.humidity,
    }))
    .filter((row) => Number.isFinite(row.t))
    .sort((a, b) => a.t - b.t)

  const times = [...new Set([...indoorPoints.map((row) => row.t), ...outdoorPoints.map((row) => row.t)])].sort((a, b) => a - b)
  const indoorTemp = seriesSamples(indoorPoints, 'temperature')
  const indoorHumid = seriesSamples(indoorPoints, 'humidity')
  const outdoorTemp = seriesSamples(outdoorPoints, 'temperature')
  const outdoorHumid = seriesSamples(outdoorPoints, 'humidity')

  // Interpolating between the two sources is what aligns the minute indoor trace  with the ~10 minute outdoor one
  // but only within normal sample spacing, a real outage (or the calibration mask) must break the line instead of being
  // bridged by a straight segment
  const indoorGap = inferredGapLimit(indoorPoints)
  const outdoorGap = inferredGapLimit(outdoorPoints)

  return times.map((t) => ({
    t,
    indoorTemp: valueOnSeries(indoorTemp, t, indoorGap),
    indoorHumid: valueOnSeries(indoorHumid, t, indoorGap),
    outdoorTemp: valueOnSeries(outdoorTemp, t, outdoorGap),
    outdoorHumid: valueOnSeries(outdoorHumid, t, outdoorGap),
  }))
}

function seriesSamples(
  points: { t: number; temperature: number | null; humidity: number | null }[],
  key: 'temperature' | 'humidity',
): { t: number; v: number }[] {
  return points.flatMap((point) => {
    const value = point[key]
    return value == null ? [] : [{ t: point.t, v: value }]
  })
}

function valueOnSeries(samples: { t: number; v: number }[], t: number, maxGap = Number.POSITIVE_INFINITY): number | null {
  if (samples.length === 0 || t < samples[0].t || t > samples[samples.length - 1].t) return null
  let lo = 0
  let hi = samples.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (samples[mid].t < t) lo = mid + 1
    else hi = mid
  }
  const right = samples[lo]
  if (right.t === t) return right.v
  if (lo === 0) return null
  const left = samples[lo - 1]
  const span = right.t - left.t
  if (span <= 0) return left.v
  // Only interpolate across the series' normal cadence; a wider bracketing gap
  // is a real hole and should stay null so the chart line breaks.
  if (span > maxGap) return null
  const fraction = (t - left.t) / span
  return left.v + (right.v - left.v) * fraction
}

export function IndoorOutdoorCharts({
  indoor,
  outdoor,
  multiDay = false,
}: {
  indoor: RoomClimateMeasurement[]
  outdoor: BuienradarMeasurement[]
  multiDay?: boolean
}) {
  const colors = useChartColors()
  const data = memoTwo(indoor, outdoor, (): ComparePoint[] => {
    const built = buildCompareData(indoor, outdoor)
    
    // Week view thins the minute-resolution union to 15 minutes so the interpolated indoor/outdoor lines stay readable
    return multiDay ? bucketByInterval(built, 15 * 60 * 1000) : built
  })

  if (data.length === 0) return null

  return (
    <>
      <CompareSeries
        title="Temperature"
        data={data}
        indoorKey="indoorTemp"
        outdoorKey="outdoorTemp"
        unit="°C"
        colors={colors}
        multiDay={multiDay}
      />
      <CompareSeries
        title="Humidity"
        data={data}
        indoorKey="indoorHumid"
        outdoorKey="outdoorHumid"
        unit="%"
        colors={colors}
        multiDay={multiDay}
      />
    </>
  )
}

function CompareSeries({
  title,
  data,
  indoorKey,
  outdoorKey,
  unit,
  colors,
  multiDay = false,
}: {
  title: string
  data: ComparePoint[]
  indoorKey: 'indoorTemp' | 'indoorHumid'
  outdoorKey: 'outdoorTemp' | 'outdoorHumid'
  unit: string
  colors: ReturnType<typeof useChartColors>
  multiDay?: boolean
}) {
  const values = data.flatMap((row) => [row[indoorKey], row[outdoorKey]]).filter((value): value is number => value != null)
  if (values.length === 0) return null
  const span = Math.max(...values) - Math.min(...values)
  const step = niceStep(span, 'decimal')
  const [yMin, yMax] = snapDomain(Math.min(...values), Math.max(...values), step, -Infinity)
  const ticks = axisTicks(yMin, yMax, step)
  const dayTicks = multiDay ? localDayTicks(data) : undefined

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <p className="chart-legend">
        <span className="swatch awake" /> Indoor
        <span className="swatch avg" /> Outdoor
      </p>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="t"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(value) => (multiDay ? formatDayStamp(Number(value)) : formatTimeInZone(Number(value)))}
              ticks={dayTicks}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
            />
            <YAxis
              domain={[yMin, yMax]}
              ticks={ticks}
              allowDecimals
              tickFormatter={(value) => formatClimateTick(Number(value), 'decimal')}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={44}
            />
            <Tooltip
              filterNull
              labelFormatter={(value) => formatPointStamp(Number(value), multiDay)}
              formatter={(value, name) => [`${formatClimateTick(Number(value ?? 0), 'decimal')}${unit}`, String(name)]}
            />
            <Line
              type="linear"
              dataKey={indoorKey}
              name="Indoor"
              stroke={colors.line}
              dot={false}
              strokeWidth={1.5}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey={outdoorKey}
              name="Outdoor"
              stroke={colors.avgLine}
              dot={false}
              strokeWidth={1.75}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

type WeatherPoint = {
  t: number
  temperature: number | null
  humidity: number | null
  precipitation: number | null
  windspeed: number | null
  sunpower: number | null
  airpressure: number | null
}

function TempHumidityChart({
  data,
  colors,
  multiDay = false,
}: {
  data: WeatherPoint[]
  colors: ReturnType<typeof useChartColors>
  multiDay?: boolean
}) {
  const dayTicks = multiDay ? localDayTicks(data) : undefined
  return (
    <section className="card chart-card">
      <h2>Temperature + humidity</h2>
      <p className="chart-legend">
        <span className="swatch awake" /> Temp
        <span className="swatch avg" /> Humidity
      </p>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="t"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(value) => (multiDay ? formatDayStamp(Number(value)) : formatTimeInZone(Number(value)))}
              ticks={dayTicks}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
            />
            <YAxis
              yAxisId="temp"
              stroke={colors.line}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={40}
              tickFormatter={(value) => Number(value).toFixed(1)}
            />
            <YAxis
              yAxisId="humid"
              orientation="right"
              stroke={colors.avgLine}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={36}
              tickFormatter={(value) => `${Math.round(Number(value))}%`}
            />
            <Tooltip
              labelFormatter={(value) => formatPointStamp(Number(value), multiDay)}
              formatter={(value, name) => [
                name === 'temperature' ? `${Number(value ?? 0).toFixed(1)}°C` : `${Number(value ?? 0).toFixed(1)}%`,
                name === 'temperature' ? 'Temp' : 'Humidity',
              ]}
            />
            <Line
              yAxisId="temp"
              type="linear"
              dataKey="temperature"
              stroke={colors.line}
              dot={false}
              strokeWidth={1.5}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              yAxisId="humid"
              type="linear"
              dataKey="humidity"
              stroke={colors.avgLine}
              dot={false}
              strokeWidth={1.5}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

function RainBars({
  data,
  colors,
  multiDay = false,
}: {
  data: WeatherPoint[]
  colors: ReturnType<typeof useChartColors>
  multiDay?: boolean
}) {
  const values = data.map((row) => row.precipitation).filter((value): value is number => value != null)
  const max = values.length > 0 ? Math.max(...values, 0.5) : 0.5
  const dayTicks = multiDay ? localDayTicks(data) : undefined

  return (
    <section className="card chart-card">
      <h2>Rain</h2>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="t"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(value) => (multiDay ? formatDayStamp(Number(value)) : formatTimeInZone(Number(value)))}
              ticks={dayTicks}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
            />
            <YAxis
              domain={[0, max]}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={40}
              tickFormatter={(value) => Number(value).toFixed(1)}
            />
            <Tooltip
              labelFormatter={(value) => formatPointStamp(Number(value), multiDay)}
              formatter={(value) => [`${Number(value ?? 0).toFixed(1)} mm`, 'Rain']}
            />
            <Bar dataKey="precipitation" fill={colors.avgLine} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export function BuienradarCharts({ measurements, multiDay = false }: { measurements: BuienradarMeasurement[]; multiDay?: boolean }) {
  const colors = useChartColors()
  const data = memoOne(measurements, (): WeatherPoint[] =>
    breakLineGaps(
      measurements
        .map((row): WeatherPoint => ({
          t: new Date(row.timestamp).getTime(),
          temperature: row.temperature,
          humidity: row.humidity,
          precipitation: row.precipitation,
          windspeed: row.windspeed,
          sunpower: row.sunpower,
          airpressure: row.airpressure,
        }))
        .filter((row) => Number.isFinite(row.t))
        .sort((a, b) => a.t - b.t),
      (t) => ({
        t,
        temperature: null,
        humidity: null,
        precipitation: null,
        windspeed: null,
        sunpower: null,
        airpressure: null,
      }),
    ),
  )

  if (data.length === 0) return null

  return (
    <>
      <TempHumidityChart data={data} colors={colors} multiDay={multiDay} />
      <RainBars data={data} colors={colors} multiDay={multiDay} />
      <ClimateSeries
        title="Wind"
        data={data}
        dataKey="windspeed"
        unit=" m/s"
        stroke={colors.avgLine}
        colors={colors}
        scale="decimal"
        multiDay={multiDay}
      />
      <ClimateSeries
        title="Sun power"
        data={data}
        dataKey="sunpower"
        unit=""
        stroke={colors.awake}
        colors={colors}
        scale="co2"
        multiDay={multiDay}
      />
    </>
  )
}
