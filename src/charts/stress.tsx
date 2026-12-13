import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {memoOne} from '../dataCache.ts'
import {useDateSeparator} from '../dateFormat.ts'
import {formatNumericDate} from '../dates.ts'
import type {GarminDay} from '../types/garmin.ts'
import {useChartColors} from './theme.ts'
import {monthChartMargin, monthTrendRows, useMonthChartAxis} from './timeAxis.ts'

export function StressTrendChart({ days, title = 'Stress trend' }: { days: GarminDay[]; title?: string | null }) {
  const monthAxis = useMonthChartAxis()
  const separator = useDateSeparator()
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
      {title ? <h2>{title}</h2> : null}
      <p className="chart-legend">
        <span className="legend-item"><span className="swatch stress-avg" />Average</span>
        <span className="legend-item"><span className="swatch stress-max" />Max</span>
      </p>
      <div className="chart">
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
              domain={[(min: number) => Math.max(0, Math.floor(min - 4)), (max: number) => Math.ceil(max + 4)]}
              allowDecimals={false}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={monthAxis ? 44 : 40}
            />
            <Tooltip labelFormatter={monthAxis ? (value) => monthAxis.tickFormatter(Number(value)) : undefined} />
            <Line type="monotone" dataKey="average" stroke={colors.line} dot={{ r: 3 }} strokeWidth={2} />
            <Line type="monotone" dataKey="max" stroke={colors.awake} dot={{ r: 3 }} strokeWidth={1.5} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
