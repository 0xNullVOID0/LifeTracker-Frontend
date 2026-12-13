import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {memoOne} from '../dataCache.ts'
import type {GarminDay, HrvSample} from '../types/garmin.ts'
import {formatNumericDate, formatTimeInZone} from '../dates.ts'
import {useDateSeparator} from '../dateFormat.ts'
import {useChartColors} from './theme.ts'
import {formatDayTime} from './timeAxis.ts'

const hrvGapMs = 7.5 * 60_000 // Allow some drift around Garmin's five-minute cadence.

export function HrvChart({
  samples,
  sleepWindows = [],
  multiDay = false,
  title = 'HRV (ms)',
}: {
  samples: HrvSample[]
  sleepWindows?: { start: number; end: number }[]
  multiDay?: boolean
  title?: string
}) {
  const separator = useDateSeparator()
  const colors = useChartColors()

  const {points, data, dateLabels} = memoOne(samples, () => {
    const points = samples
      .map((sample) => ({ t: Date.parse(sample.timestamp), value: sample.value, date: sample.date }))
      .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.value))
      .sort((a, b) => a.t - b.t)
    const dates = new Map<string, { first: number; last: number }>()
    const data: { x: number; t: number; value: number | null; isolated?: boolean }[] = []
    let breakBefore = true
    points.forEach((point, index) => {
      const next = points[index + 1]
      const breakAfter = next == null || next.date !== point.date || next.t - point.t > hrvGapMs
      data.push({ x: index, t: point.t, value: point.value, isolated: breakBefore && breakAfter })
      // Break the line halfway between samples without adding width to the axis.
      if (next && breakAfter) data.push({ x: index + 0.5, t: point.t, value: null })
      breakBefore = breakAfter
      const date = dates.get(point.date)
      if (date) date.last = index
      else dates.set(point.date, { first: index, last: index })
    })
    const dateLabels = new Map([...dates].map(([date, { first, last }]) =>
      [(first + last) / 2, date] as const,
    ))
    return {points, data, dateLabels}
  })

  if (points.length === 0) {
    return (
      <section className="card chart-card">
        <h2>{title}</h2>
        <p className="empty">No HRV samples for this period.</p>
      </section>
    )
  }

  const values = points.map((point) => point.value)
  const yMin = Math.max(0, Math.min(...values) - 20)
  const yMax = Math.max(...values) + 20

  const last = points.length - 1
  const bands = sleepWindows.flatMap(({ start, end }) => {
    const first = points.findIndex((point) => point.t >= start && point.t <= end)
    if (first < 0) return []
    return [{ start: first, end: points.findLastIndex((point) => point.t >= start && point.t <= end) }]
  })
  const ticks = multiDay ? [...dateLabels.keys()] :
    Array.from({ length: Math.min(last, 5) + 1 }, (_, index) => Math.round(index * last / Math.max(1, Math.min(last, 5))))

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <p className="chart-legend">
        <span className="swatch" style={{ background: colors.line }} /> HRV (ms) · Recorded samples only
        {bands.length > 0 ? <><span className="swatch sleep" /> Sleep</> : null}
      </p>
      <div className="chart" role="img" aria-label={`${title} line chart in milliseconds`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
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
              dataKey="x"
              type="number"
              domain={last === 0 ? [-1, 1] : [0, last]}
              tickFormatter={(x: number) => multiDay ? formatNumericDate(dateLabels.get(x) ?? '', separator, 'short') : formatTimeInZone(points[x].t)}
              ticks={ticks}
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
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null
                const row = payload[0].payload as (typeof data)[number]
                if (row.value == null) return null
                const inSleep = sleepWindows.some((band) => row.t >= band.start && row.t <= band.end)
                return (
                  <div className="chart-tooltip">
                    <div>{formatDayTime(row.t)}</div>
                    <div>{row.value.toFixed(0)} ms{inSleep ? ' · sleep' : ''}</div>
                  </div>
                )
              }}
            />
            <Line
              type="linear" dataKey="value" stroke={colors.line} strokeWidth={1.25}
              connectNulls={false} isAnimationActive={false}
              dot={({ cx, cy, payload }) => payload?.isolated ? <circle cx={cx} cy={cy} r={2.5} fill={colors.line} /> : null}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export function HrvTrendChart({ days, title = 'HRV trend' }: { days: GarminDay[]; title?: string }) {
  const separator = useDateSeparator()
  const colors = useChartColors()
  const data = memoOne(days, () =>
    days
      .flatMap((day) =>
        day.hrv && day.hrv.avgOvernightHrv != null
          ? [{ date: day.date, avg: day.hrv.avgOvernightHrv, status: day.hrv.status ?? 'Unknown' }]
          : [],
      )
      .sort((a, b) => a.date.localeCompare(b.date)),
  )

  if (data.length === 0) {
    return (
      <section className="card chart-card">
        <h2>{title}</h2>
        <p className="empty">No HRV data for this period.</p>
      </section>
    )
  }

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <p className="chart-legend">
        <span className="swatch" style={{ background: colors.line }} /> Average overnight HRV
      </p>
      <div className="chart" role="img" aria-label={`${title} average overnight HRV trend in milliseconds`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="date"
              tickFormatter={(value) => formatNumericDate(String(value), separator, 'short')}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
            />
            <YAxis
              domain={[(min: number) => Math.max(0, Math.floor(min - 20)), (max: number) => Math.ceil(max + 20)]}
              allowDecimals={false}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={40}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null
                const row = payload[0].payload as { date: string; avg: number; status: string }
                return (
                  <div className="chart-tooltip">
                    <div>{row.date}</div>
                    <div>{row.avg.toFixed(0)} ms</div>
                    <div>{row.status}</div>
                  </div>
                )
              }}
            />
            <Line type="monotone" dataKey="avg" name="Avg overnight HRV" stroke={colors.line} dot={{ r: 3 }} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
