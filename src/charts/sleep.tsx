import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {memoOne} from '../dataCache.ts'
import type {DailySleep} from '../types/garmin.ts'
import {useChartColors} from './theme.ts'
import {formatDayLabel, formatNumericDate, toIsoDateInZone} from '../dates.ts'
import {useDateSeparator} from '../dateFormat.ts'
import {chartDayCenter, monthChartMargin, useMonthChartAxis} from './timeAxis.ts'

function SleepStagesLegend({title, colors}: {title: string; colors: ReturnType<typeof useChartColors>}) {
  return (
    <div className="chart-legend sleep-stages-legend">
      <h2>{title}:</h2>
      <span className="legend-item"><span className="swatch" style={{ background: colors.deep }} />Deep</span>
      <span className="legend-item"><span className="swatch" style={{ background: colors.light }} />Light</span>
      <span className="legend-item"><span className="swatch" style={{ background: colors.rem }} />REM</span>
      <span className="legend-item"><span className="swatch" style={{ background: colors.awake }} />Awake</span>
    </div>
  )
}

export function SleepWeekChart({
  nights,
  selected,
  onSelect,
  title = 'Sleep week',
  monthView = false,
}: {
  nights: { date: string; sleep: DailySleep | null }[]
  selected?: string
  onSelect: (date: string) => void
  title?: string
  monthView?: boolean
}) {
  const monthAxis = useMonthChartAxis()
  const separator = useDateSeparator()
  const colors = useChartColors()
  const data = memoOne(nights, () =>
    nights.map((night) => ({
      date: night.date,
      t: chartDayCenter(night.date),
      awake: (night.sleep?.awakeSleepSeconds ?? 0) / 3600,
      light: (night.sleep?.lightSleepSeconds ?? 0) / 3600,
      rem: (night.sleep?.remSleepSeconds ?? 0) / 3600,
      deep: (night.sleep?.deepSleepSeconds ?? 0) / 3600,
      total: (night.sleep?.sleepTimeSeconds ?? 0) / 3600,
    })),
  )
  const hasSleep = nights.some((night) => night.sleep)

  if (!hasSleep) {
    return (
      <section className="card chart-card">
        <h2>{title}</h2>
        <p className="empty">No sleep data for this period.</p>
      </section>
    )
  }

  return (
    <section className="card chart-card">
      <SleepStagesLegend title={title} colors={colors} />
      <div className="chart sleep-stages-plot">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={monthAxis ? monthChartMargin() : { top: 8, right: 8, left: 0, bottom: 0 }}
            onClick={(state, event) => {
              const payload = state as { activeLabel?: string | number } | undefined
              if (!payload?.activeLabel) return
              event.preventDefault()
              onSelect(monthAxis ? toIsoDateInZone(new Date(Number(payload.activeLabel))) : String(payload.activeLabel))
            }}
          >
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="date"
              tickFormatter={(value) => (monthView ? formatNumericDate(String(value), separator, 'short') : formatDayLabel(value))}
              {...monthAxis}
              stroke={colors.text}
              tick={{ fill: colors.text, fontSize: 12 }}
            />
            <YAxis unit="h" stroke={colors.text} tick={{ fill: colors.text, fontSize: 12 }} width={monthAxis ? 44 : 36} />
            <Tooltip
              cursor={false}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null
                const total = Number(payload[0]?.payload?.total ?? 0)
                return (
                  <div style={{ background: '#fff', border: '1px solid #ccc', borderRadius: 3, padding: 10, fontSize: 12, color: '#545454' }}>
                     <div>{formatDayLabel(monthAxis ? toIsoDateInZone(new Date(Number(label))) : String(label))}</div>
                    {payload.map((entry) => (
                      <div key={String(entry.dataKey)} style={{ color: entry.color }}>
                        {String(entry.name)} : {Number(entry.value ?? 0).toFixed(1)}h
                      </div>
                    ))}
                    <div style={{ fontWeight: 600, color: '#545454', marginTop: 4 }}>
                      Total : {total.toFixed(1)}h
                    </div>
                  </div>
                )
              }}
            />
            <Bar dataKey="deep" stackId="s" fill={colors.deep} name="Deep" cursor="pointer" />
            <Bar dataKey="light" stackId="s" fill={colors.light} name="Light" cursor="pointer" />
            <Bar dataKey="rem" stackId="s" fill={colors.rem} name="REM" cursor="pointer" />
            <Bar dataKey="awake" stackId="s" fill={colors.awake} name="Awake" cursor="pointer" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {selected ? <p className="chart-legend">Selected {selected}</p> : null}
    </section>
  )
}

export function SleepStagesChart({ sleep }: { sleep: DailySleep }) {
  const colors = useChartColors()
  const data = memoOne(sleep, () => [
    {
      name: 'Stages',
      deep: sleep.deepSleepSeconds / 3600,
      light: sleep.lightSleepSeconds / 3600,
      rem: sleep.remSleepSeconds / 3600,
      awake: sleep.awakeSleepSeconds / 3600,
    },
  ])

  return (
    <section className="card chart-card">
      <SleepStagesLegend title="Sleep stages" colors={colors} />
      <div className="chart chart-short sleep-stages-plot">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
            <XAxis type="number" unit="h" stroke={colors.text} tick={{ fill: colors.text, fontSize: 12 }} />
            <YAxis type="category" dataKey="name" hide />
            <Tooltip
              formatter={(value, name) => [`${Number(value ?? 0).toFixed(1)}h`, String(name)]}
            />
            <Bar dataKey="deep" stackId="s" fill={colors.deep} name="Deep" />
            <Bar dataKey="light" stackId="s" fill={colors.light} name="Light" />
            <Bar dataKey="rem" stackId="s" fill={colors.rem} name="REM" />
            <Bar dataKey="awake" stackId="s" fill={colors.awake} name="Awake" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
