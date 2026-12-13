import {useContext} from 'react'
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
import {axisTicks, snapDomain} from './scales.ts'
import {useChartColors} from './theme.ts'
import {formatDayTime, MonthChartDates, monthChartMargin, monthTrendRows, useMonthChartAxis} from './timeAxis.ts'

export function HrvChart({
  samples,
  multiDay = false,
  title = 'HRV (ms)',
}: {
  samples: HrvSample[]
  multiDay?: boolean
  title?: string
}) {
  const monthView = Boolean(useContext(MonthChartDates))
  const separator = useDateSeparator()
  const colors = useChartColors()

  const {points, data, dateLabels} = memoOne(samples, () => {
    const points = samples
      .map((sample) => ({ t: Date.parse(sample.timestamp), value: sample.value, date: sample.date }))
      .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.value))
      .sort((a, b) => a.date.localeCompare(b.date) || a.t - b.t)
    const dateLabels = new Map<number, string>()
    const data = points.map((point, index) => {
      if (point.date !== points[index - 1]?.date) {
        dateLabels.set(index, point.date)
      }
      return { x: index, ...point }
    })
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
  const [yMin, yMax] = snapDomain(Math.min(...values) - 5, Math.max(...values) + 5, 25)

  const last = points.length - 1
  const domain: [number, number] = last === 0 ? [-1, 1] : [0, last]
  const ticks = multiDay ? [...dateLabels.keys()] :
    Array.from({ length: Math.min(last, 5) + 1 }, (_, index) => Math.round(index * last / Math.max(1, Math.min(last, 5))))

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <p className="chart-legend">
        <span className="legend-item"><span className="swatch" style={{ background: colors.line }} />HRV (ms)</span>
        <span className="legend-item"><span className="swatch sleep" />Sleep</span>
        {multiDay ? <span>Recorded nights only</span> : null}
      </p>
      <div className="chart" role="img" aria-label={`${title} line chart in milliseconds`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={monthView ? monthChartMargin() : { top: 8, right: 8, left: 0, bottom: 0 }}
          >
            <ReferenceArea x1={domain[0]} x2={domain[1]} fill={colors.sleepBand} ifOverflow="hidden" />
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="x"
              type="number"
              domain={domain}
              tickFormatter={(x: number) => multiDay ? formatNumericDate(dateLabels.get(x) ?? '', separator, 'short') : formatTimeInZone(points[x].t)}
              ticks={ticks}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
            />
            <YAxis
              domain={[yMin, yMax]}
              ticks={axisTicks(yMin, yMax, 25)}
              allowDecimals={false}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={monthView ? 44 : 40}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null
                const row = payload[0].payload as (typeof data)[number]
                return (
                  <div className="chart-tooltip">
                    {multiDay ? <div>Sleep date {formatNumericDate(row.date, separator)}</div> : null}
                    <div>{formatDayTime(row.t)}</div>
                    <div>{row.value.toFixed(0)} ms</div>
                  </div>
                )
              }}
            />
            <Line
              type="linear" dataKey="value" stroke={colors.line} strokeWidth={1.25}
              isAnimationActive={false} dot={last === 0 ? { r: 2.5 } : false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export function HrvTrendChart({ days, title = 'HRV trend' }: { days: GarminDay[]; title?: string }) {
  const monthAxis = useMonthChartAxis()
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
        <span className="legend-item"><span className="swatch" style={{ background: colors.line }} />Average overnight HRV</span>
      </p>
      <div className="chart" role="img" aria-label={`${title} average overnight HRV trend in milliseconds`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={monthTrendRows(data, monthAxis?.ticks)} margin={monthAxis ? monthChartMargin() : { top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="date"
              tickFormatter={(value) => formatNumericDate(String(value), separator, 'short')}
              {...monthAxis}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
            />
            <YAxis
              domain={[(min: number) => Math.max(0, Math.floor(min - 20)), (max: number) => Math.ceil(max + 20)]}
              allowDecimals={false}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={monthAxis ? 44 : 40}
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
