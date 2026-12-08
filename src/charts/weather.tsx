import {Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts'
import {memoOne} from '../dataCache.ts'
import type {BuienradarMeasurement} from '../types/buienradar.ts'
import {ClimateSeries} from './NumericSeriesChart.tsx'
import {breakLineGaps} from './series.ts'
import {useChartColors} from './theme.ts'
import {sensorTimeAxis} from './timeAxis.ts'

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
  const { ticks: dayTicks, tickFormatter, labelFormatter } = sensorTimeAxis(data, multiDay)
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
              tickFormatter={tickFormatter}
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
              labelFormatter={(value) => labelFormatter(Number(value))}
              formatter={(value, name) => {
                const channel = name === 'temperature' ? 'Temp' : 'Humidity'
                const valueText =
                  name === 'temperature'
                    ? `${Number(value ?? 0).toFixed(1)}°C`
                    : `${Number(value ?? 0).toFixed(1)}%`
                return `${channel}: ${valueText}`
              }}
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
  const { ticks: dayTicks, tickFormatter, labelFormatter } = sensorTimeAxis(data, multiDay)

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
              tickFormatter={tickFormatter}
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
              labelFormatter={(value) => labelFormatter(Number(value))}
              formatter={(value) => `Rain: ${Number(value ?? 0).toFixed(1)} mm`}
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
