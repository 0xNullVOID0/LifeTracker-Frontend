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
import {breakLineGaps} from './series.ts'
import {useChartColors} from './theme.ts'
import {formatDayStamp, formatDayTime, formatTickTime, localDayTicks} from './timeAxis.ts'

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
  const colors = useChartColors()
  const data = memoOne(samples, () => {
    const sorted = samples
      .map((sample) => ({
        t: new Date(sample.timestamp).getTime(),
        value: sample.value,
      }))
      .filter((sample) => Number.isFinite(sample.t) && Number.isFinite(sample.value))
      .sort((a, b) => a.t - b.t)
    return breakLineGaps(
      sorted.map((sample) => ({ ...sample, value: sample.value as number | null })),
      (t) => ({ t, value: null }),
    )
  })
  if (data.length === 0) {
    return (
      <section className="card chart-card">
        <h2>{title}</h2>
        <p className="empty">No HRV samples for this period.</p>
      </section>
    )
  }
  const values = data.map((sample) => sample.value).filter((v): v is number => v != null)
  const yMin = Math.max(0, Math.min(...values) - 20)
  const yMax = Math.max(...values) + 20
  const tMin = data[0].t
  const tMax = data[data.length - 1].t
  const overlapping = sleepWindows.filter((band) => band.end > tMin && band.start < tMax)
  const bands = overlapping.length > 0 ? overlapping : []

  const dayTicks = multiDay ? localDayTicks(data) : undefined
  const tickFormatter = multiDay ? formatDayStamp : formatTickTime

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <p className="chart-legend">
        <span className="swatch" style={{ background: colors.line }} /> HRV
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
              dataKey="t"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={tickFormatter}
              ticks={dayTicks}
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
                const row = payload[0].payload as { value?: number | null }
                if (row.value == null) return null
                const t = Number(label)
                const inSleep = bands.some((band) => t >= band.start && t <= band.end)
                const stamp = formatDayTime(t)
                return (
                  <div className="chart-tooltip">
                    <div>{stamp}</div>
                    <div>{row.value.toFixed(0)} ms{inSleep ? ' · sleep' : ''}</div>
                  </div>
                )
              }}
            />
            <Line type="linear" dataKey="value" stroke={colors.line} dot={false} strokeWidth={1.25} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export function HrvTrendChart({ days, title = 'HRV trend' }: { days: GarminDay[]; title?: string }) {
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
              tickFormatter={(value) => String(value).slice(5).replace('-', '/')}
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
