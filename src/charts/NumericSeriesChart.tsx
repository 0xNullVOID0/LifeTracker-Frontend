import {CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts'
import type {useChartColors} from './theme.ts'
import {monthChartMargin, sensorTimeAxis, useMonthChartAxis} from './timeAxis.ts'
import {axisTicks, formatClimateTick, niceStep, snapDomain} from './scales.ts'

type NumericPoint = { t: number } & Record<string, number | null>

export function ClimateSeries({
  title,
  name,
  data,
  dataKey,
  unit,
  stroke,
  colors,
  scale,
  multiDay = false,
}: {
  title: string
  name: string
  data: NumericPoint[]
  dataKey: string
  unit: string
  stroke: string
  colors: ReturnType<typeof useChartColors>
  scale: 'co2' | 'decimal'
  multiDay?: boolean
}) {
  const monthAxis = useMonthChartAxis()
  const values = data.map((row) => row[dataKey]).filter((value): value is number => value != null)
  if (values.length === 0) return null
  const span = Math.max(...values) - Math.min(...values)
  const step = niceStep(span, scale)
  const [yMin, yMax] = snapDomain(Math.min(...values), Math.max(...values), step, scale === 'co2' ? 0 : -Infinity)
  const ticks = axisTicks(yMin, yMax, step)
  const { ticks: dayTicks, tickFormatter, labelFormatter } = sensorTimeAxis(data, multiDay)

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={monthAxis ? monthChartMargin() : { top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="t"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={tickFormatter}
              ticks={dayTicks}
              {...monthAxis}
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
              width={monthAxis || scale !== 'co2' ? 44 : 40}
            />
            <Tooltip
              labelFormatter={(value) => labelFormatter(Number(value))}
              formatter={(value) => `${formatClimateTick(Number(value ?? 0), scale)}${unit}`}
            />
            <Line
              type="linear"
              name={name}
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
