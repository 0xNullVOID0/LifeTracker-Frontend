import {useMemo} from 'react'
import type {RoomClimateMeasurement} from '../types/climate.ts'
import {ClimateSeries} from './NumericSeriesChart.tsx'
import {climatePoints, type ClimatePoint, maskEsp32Calibration} from './climateData.ts'
import {breakLineGaps, bucketSensorSeries} from './series.ts'
import {useChartColors} from './theme.ts'

export function RoomClimateCharts({ measurements, multiDay = false }: { measurements: RoomClimateMeasurement[]; multiDay?: boolean }) {
  const colors = useChartColors()
  const points = useMemo(() => maskEsp32Calibration(climatePoints(measurements)), [measurements])
  const data = useMemo((): ClimatePoint[] => {
    const empty = (t: number): ClimatePoint => ({ t, temperature: null, humidity: null, co2: null })
    if (!multiDay) return breakLineGaps(points, empty)
    return Array.from(bucketSensorSeries(points, ['temperature', 'humidity', 'co2']), ([t, row]) => ({
      ...empty(t), ...row,
    })).sort((a, b) => a.t - b.t)
  }, [points, multiDay])

  if (data.length === 0) return null

  return (
    <>
      <ClimateSeries title="CO₂" name="CO₂" data={data} dataKey="co2" unit=" ppm" stroke={colors.avgLine} colors={colors} scale="co2" multiDay={multiDay} />
      <ClimateSeries
        title="Temperature"
        name="Temperature"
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
        name="Humidity"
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
