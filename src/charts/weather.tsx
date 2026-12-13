import {useMemo} from 'react'
import {Bar, CartesianGrid, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts'
import {memoOne} from '../dataCache.ts'
import type {Range} from '../range.ts'
import type {BuienradarMeasurement} from '../types/buienradar.ts'
import {ClimateSeries} from './NumericSeriesChart.tsx'
import {breakLineGaps, bucketSensorSeries} from './series.ts'
import {useChartColors} from './theme.ts'
import {monthChartMargin, sensorTimeAxis, useMonthChartAxis} from './timeAxis.ts'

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
  const monthAxis = useMonthChartAxis()
  const { ticks: dayTicks, tickFormatter, labelFormatter } = sensorTimeAxis(data, multiDay)
  return (
    <section className="card chart-card">
      <p className="chart-legend">
        <span className="legend-item"><span className="swatch" style={{ background: colors.temperature }} />Temperature</span>
        <span className="legend-item"><span className="swatch" style={{ background: colors.avgLine }} />Humidity</span>
      </p>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={monthAxis ? monthChartMargin(true) : { top: 8, right: 8, left: 0, bottom: 0 }}>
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
              yAxisId="temp"
              stroke={colors.temperature}
              tick={{ fill: colors.temperature, fontSize: 12 }}
              width={monthAxis ? 44 : 40}
              tickFormatter={(value) => Number(value).toFixed(1)}
            />
            <YAxis
              yAxisId="humid"
              orientation="right"
              stroke={colors.avgLine}
              tick={{ fill: colors.text, fontSize: 12 }}
              width={monthAxis ? 44 : 36}
              tickFormatter={(value) => `${Math.round(Number(value))}%`}
            />
            <Tooltip
              labelFormatter={(value) => labelFormatter(Number(value))}
              formatter={(value, name) =>
                 name === 'Temperature'
                  ? `${Number(value ?? 0).toFixed(1)}°C`
                  : `${Number(value ?? 0).toFixed(1)}%`
              }
            />
            <Line
              yAxisId="temp"
               name="Temperature"
              type="linear"
              dataKey="temperature"
              stroke={colors.temperature}
              dot={false}
              strokeWidth={1.5}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              yAxisId="humid"
              name="Humidity"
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

function RainSunChart({
  data,
  colors,
  multiDay = false,
  bucketMinutes,
}: {
  data: Pick<WeatherPoint, 't' | 'precipitation' | 'sunpower'>[]
  colors: ReturnType<typeof useChartColors>
  multiDay?: boolean
  bucketMinutes: number
}) {
  const monthAxis = useMonthChartAxis()
  const rainMax = data.reduce((max, row) => Math.max(max, row.precipitation ?? -Infinity), -Infinity)
  const sunMax = data.reduce((max, row) => Math.max(max, row.sunpower ?? -Infinity), -Infinity)
  const hasRain = Number.isFinite(rainMax)
  const hasSun = Number.isFinite(sunMax)
  const { ticks: dayTicks, tickFormatter, labelFormatter } = sensorTimeAxis(data, multiDay)
  const margin = monthAxis ? monthChartMargin(hasRain && hasSun) : { top: 8, right: 8, left: 0, bottom: 0 }
  const tick = { fill: colors.text, fontSize: 12 }
  const timeAxis = {
    dataKey: 't', type: 'number' as const, domain: ['dataMin', 'dataMax'] as [string, string],
    padding: monthAxis ? undefined : { left: 9, right: 9 }, tickFormatter, ticks: dayTicks, stroke: colors.text, tick,
    ...monthAxis,
  }

  if (!hasRain && !hasSun) return null

  return (
    <section className="card chart-card">
      <h2>{hasRain && hasSun ? 'Rain & sun power' : hasRain ? 'Rain' : 'Sun power'}</h2>
      <p className="chart-legend">
        {hasRain ? <span className="legend-item"><span className="swatch avg" />Rain (mm)</span> : null}
        {hasSun ? <span className="legend-item"><span className="swatch" style={{ background: colors.sunPower }} />Sun power (W/m²)</span> : null}
      </p>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={margin}>
            <CartesianGrid yAxisId={hasRain ? 'rain' : 'sun'} stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis {...timeAxis} />
            {hasRain ? <YAxis yAxisId="rain" domain={[0, Math.max(rainMax, 0.5)]} stroke={colors.avgLine}
              tick={{ ...tick, fill: colors.avgLine }} width={monthAxis ? 44 : 40} tickFormatter={(value) => Number(value).toFixed(1)} /> : null}
            {hasSun ? <YAxis yAxisId="sun" orientation={hasRain ? 'right' : 'left'} domain={[0, Math.max(1, sunMax)]}
              stroke={colors.sunPower} tick={{ ...tick, fill: colors.sunPower }} width={monthAxis ? 44 : 40} allowDecimals={false} /> : null}
            <Tooltip labelFormatter={(value) => `${labelFormatter(Number(value))}${bucketMinutes ? ` (${bucketMinutes} min avg)` : ''}`}
              formatter={(value, name) => name === 'Rain' ? `${Number(value).toFixed(1)} mm` : `${Math.round(Number(value))} W/m²`} />
            {hasRain ? <Bar yAxisId="rain" dataKey="precipitation" name="Rain" fill={colors.avgLine}
              barSize={bucketMinutes === 30 ? 2 : undefined} maxBarSize={18} isAnimationActive={false} /> : null}
            {hasSun ? <Line yAxisId="sun" dataKey="sunpower" name="Sun power" stroke={colors.sunPower} strokeWidth={1.5}
              dot={false} connectNulls={false} isAnimationActive={false} /> : null}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export function BuienradarCharts({ measurements, range = 'day' }: {
  measurements: BuienradarMeasurement[]; range?: Range
}) {
  const colors = useChartColors()
  const multiDay = range !== 'day'
  const bucketMinutes = range === 'month' ? 30 : range === 'week' ? 20 : 0
  const {data, points} = memoOne(measurements, () => {
    const points = measurements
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
      .sort((a, b) => a.t - b.t)
    const data = breakLineGaps(points,
      (t) => ({
        t,
        temperature: null,
        humidity: null,
        precipitation: null,
        windspeed: null,
        sunpower: null,
        airpressure: null,
      }),
    )
    return {data, points}
  })

  const bucketedData = useMemo(() => {
    if (!bucketMinutes) return data
    const keys = bucketMinutes === 30 ? ['precipitation', 'sunpower', 'windspeed'] as const : ['precipitation', 'sunpower'] as const
    return [...bucketSensorSeries(points, keys, bucketMinutes * 60_000)]
      .map(([t, row]) => ({
        t, precipitation: row.precipitation ?? null, sunpower: row.sunpower ?? null, windspeed: row.windspeed ?? null,
      }))
      .sort((a, b) => a.t - b.t)
  }, [bucketMinutes, data, points])

  if (data.length === 0) return null

  return (
    <>
      <TempHumidityChart data={data} colors={colors} multiDay={multiDay} />
      <RainSunChart data={bucketedData} colors={colors} multiDay={multiDay} bucketMinutes={bucketMinutes} />
      <ClimateSeries
        title="Wind"
        name={range === 'month' ? 'Wind (30 min avg)' : 'Wind'}
        data={range === 'month' ? bucketedData : data}
        dataKey="windspeed"
        unit=" m/s"
        stroke={colors.avgLine}
        colors={colors}
        scale="decimal"
        multiDay={multiDay}
      />
    </>
  )
}
