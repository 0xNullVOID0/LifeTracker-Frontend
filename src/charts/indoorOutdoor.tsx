import {useMemo} from 'react'
import {CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts'
import type {BuienradarMeasurement} from '../types/buienradar.ts'
import type {RoomClimateMeasurement} from '../types/climate.ts'
import {buildCompareData, type ComparePoint} from './compareData.ts'
import {axisTicks, formatClimateTick, niceStep, snapDomain} from './scales.ts'
import {useChartColors} from './theme.ts'
import {monthChartMargin, sensorTimeAxis, useMonthChartAxis} from './timeAxis.ts'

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
  const data = useMemo(() => buildCompareData(indoor, outdoor, multiDay), [indoor, outdoor, multiDay])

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
  const monthAxis = useMonthChartAxis()
  const values = data.flatMap((row) => [row[indoorKey], row[outdoorKey]]).filter((value): value is number => value != null)
  if (values.length === 0) return null
  const span = Math.max(...values) - Math.min(...values)
  const step = niceStep(span, 'decimal')
  const [yMin, yMax] = snapDomain(Math.min(...values), Math.max(...values), step, -Infinity)
  const ticks = axisTicks(yMin, yMax, step)
  const { ticks: dayTicks, tickFormatter, labelFormatter } = sensorTimeAxis(data, multiDay)

  return (
    <section className="card chart-card">
      <h2>{title}</h2>
      <p className="chart-legend">
        <span className="swatch awake" /> Indoor
        <span className="swatch avg" /> Outdoor
      </p>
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
              allowDecimals
              tickFormatter={(value) => formatClimateTick(Number(value), 'decimal')}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={44}
            />
            <Tooltip
              filterNull
              labelFormatter={(value) => labelFormatter(Number(value))}
              formatter={(value) => `${formatClimateTick(Number(value ?? 0), 'decimal')}${unit}`}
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
