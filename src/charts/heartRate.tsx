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
import {formatNumericDate, toIsoDate} from '../dates.ts'
import {useDateSeparator} from '../dateFormat.ts'
import type {GarminDay, HeartRateSample} from '../types/garmin.ts'
import {breakLineGaps} from './series.ts'
import {useChartColors} from './theme.ts'
import {formatDayStamp, formatDayTime, formatTickTime, localDayTicks, monthChartMargin, monthTrendRows, useMonthChartAxis} from './timeAxis.ts'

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
  title?: string | null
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
        {title ? <h2>{title}</h2> : null}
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
  const dayTicks = multiDay ? localDayTicks(data) : undefined
  const tickFormatter = multiDay ? formatDayStamp : formatTickTime

  return (
    <section className="card chart-card">
      {title ? <h2>{title}</h2> : null}
      <p className="chart-legend">
        <span className="legend-item"><span className="swatch sleep" />Sleep</span>
        <span className="legend-item"><span className="swatch avg" />Average</span>
      </p>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            onClick={(state, event) => {
              const payload = state as { activeLabel?: number | string } | undefined
              const label = payload?.activeLabel
              if (label == null || !onSelect) return
              event.preventDefault()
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
                const row = payload[0].payload as { sleeping?: boolean; bpm?: number | null; avg?: number | null }
                if (row.bpm == null && row.avg == null) return null
                const t = Number(label)

                // Match the shaded sleep bands rather than the sparse per sample so the "sleep" tooltip works for the whole sleep range on chart
                const inSleep = row.sleeping || bands.some((band) => t >= band.start && t <= band.end)
                const stamp = formatDayTime(t)
                return (
                  <div className="chart-tooltip">
                    <div>{stamp}</div>
                    {row.bpm != null ? (
                      <div>
                        {row.bpm} BPM{inSleep ? ' · sleep' : ''}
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

export function HeartRateTrendChart({ days, title = 'Heart rate trend' }: { days: GarminDay[]; title?: string | null }) {
  const monthAxis = useMonthChartAxis()
  const separator = useDateSeparator()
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
        {title ? <h2>{title}</h2> : null}
        <p className="empty">No heart rate data for this period.</p>
      </section>
    )
  }

  return (
    <section className="card chart-card">
      {title ? <h2>{title}</h2> : null}
      <p className="chart-legend">
        <span className="legend-item"><span className="swatch" style={{ background: colors.line }} />Resting</span>
        <span className="legend-item"><span className="swatch" style={{ background: colors.deep }} />Min</span>
        <span className="legend-item"><span className="swatch" style={{ background: colors.awake }} />Max</span>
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
            <Line type="monotone" dataKey="resting" name="Resting" stroke={colors.line} dot={{ r: 3 }} strokeWidth={2} />
            <Line type="monotone" dataKey="min" name="Min" stroke={colors.deep} dot={{ r: 2 }} strokeWidth={1.5} />
            <Line type="monotone" dataKey="max" name="Max" stroke={colors.awake} dot={{ r: 2 }} strokeWidth={1.5} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
