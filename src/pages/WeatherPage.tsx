import {useState} from 'react'
import {fetchBuienradarSeries, syncBuienradar} from '../api/buienradar.ts'
import {getAzureToken} from '../api/azure.ts'
import {ApiError} from '../api/client.ts'
import {AzureLoginForm} from '../AzureLoginForm.tsx'
import {DataGapNote} from '../DataGapNote.tsx'
import {ErrorNote} from '../ErrorNote.tsx'
import {DataSourceToggle} from '../DataSourceToggle.tsx'
import {RangeToggle} from '../RangeToggle.tsx'
import {useRange} from '../useRange.ts'
import {weekDates} from '../sleepMath.ts'
import {buienradarDay, buienradarRange} from '../seriesCache.ts'
import {useDataSource} from '../dataSource.ts'
import {useAuth} from '../auth/AuthProvider.tsx'
import {BuienradarCharts} from '../charts/weather.tsx'
import {cacheKeys, hasCache, loadCache, readCache, refreshScopes} from '../dataCache.ts'
import {DateStepper} from '../DateStepper.tsx'
import {addDays, appDayStart, formatNumericDate, todayLocal} from '../dates.ts'
import {useDateSeparator} from '../dateFormat.ts'
import {analyzeCoverage, coveragePercent, timestampsOf} from '../gaps.ts'
import type {BuienradarMeasurement} from '../types/buienradar.ts'
import {TodayButton, UpdateNowButton} from '../RefreshButtons.tsx'
import {liveMinuteMs, useLiveRefresh} from '../useLiveRefresh.ts'
import {useRequestedDate} from '../useRequestedDate.ts'
import {useNow} from '../useNow.ts'
import {GarminNav} from './NavBar.tsx'

export function WeatherPage() {
  const separator = useDateSeparator()
  const { logout } = useAuth()
  const source = useDataSource()
  const needsAzure = source === 'prod'
  const { date, requestedDate, onSubmit, requestDate } = useRequestedDate()
  const [rangeParam, setRange] = useRange('day')
  const view = rangeParam === 'week' ? 'week' : 'day'
  const dateRange = view === 'week' ? weekDates(requestedDate) : [requestedDate]
  const rangeStart = dateRange[0]
  const rangeEnd = dateRange[dateRange.length - 1]
  const [azureToken, setAzureToken] = useState(getAzureToken)
  const [rows, setRows] = useState<BuienradarMeasurement[] | null>(
    () => readCache<BuienradarMeasurement[]>(cacheKeys.buienradar)?.value ?? null,
  )
  const [error, setError] = useState<string | null>(null)
  const now = useNow()
  const [syncing, setSyncing] = useState(false)
  const [showStats, setShowStats] = useState(false)

  const { pending, cooldownMs, updateNow } = useLiveRefresh(
    `${source}:${azureToken ?? ''}`,
    async ({ mode, isCurrent }) => {
      if (needsAzure && !azureToken) return
      try {
        const result = await loadCache(cacheKeys.buienradar, () => fetchBuienradarSeries(source), {
          force: mode === 'manual',
          maxAge: mode === 'poll' ? 0 : liveMinuteMs,
        })
        if (!isCurrent()) return
        setRows(result)
        setError(null)
      } catch (caught) {
        if (!isCurrent()) return
        if (needsAzure && caught instanceof ApiError && caught.status === 401) {
          setRows(null)
          setAzureToken(null)
          setError('Azure session expired. Sign in again.')
          return
        }
        if (mode === 'initial' && !hasCache(cacheKeys.buienradar)) setRows(null)
        setError(caught instanceof ApiError ? caught.message : 'Could not load Weather')
      }
    },
    needsAzure && !azureToken ? null : liveMinuteMs,
    { scope: refreshScopes.sensors, warm: hasCache(cacheKeys.buienradar) && (!needsAzure || Boolean(azureToken)) },
  )

  const dayRows = rows ? view === 'week' ? buienradarRange(rows, dateRange) 
  : buienradarDay(rows, requestedDate) : emptyBuienradar
  const latest = dayRows.length > 0 ? newest(dayRows) : null
  const windowStart = appDayStart(rangeStart)
  const windowEnd = Math.min(appDayStart(rangeEnd, 1), now)
  const coverage = analyzeCoverage(timestampsOf(dayRows), windowStart, windowEnd)
  const today = todayLocal()
  const isToday = view === 'day' && requestedDate === today

  async function onSync() {
    setSyncing(true)
    setError(null)
    try {
      await syncBuienradar(source)
      const result = await loadCache(cacheKeys.buienradar, () => fetchBuienradarSeries(source), { force: true })
      setRows(result)
      setError(null)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Weather sync failed')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <main className="page wide">
      <header className="topbar">
        <div>
          <h1>Weather</h1>
          <GarminNav />
        </div>
        <div className="topbar-actions">
          <DataSourceToggle />
          <button type="button" className="ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      <p className="lede">Heino station measurements</p>

      {needsAzure && !azureToken ? (
        <AzureLoginForm onLoggedIn={setAzureToken} />
      ) : (
      <>
      <form className="toolbar" onSubmit={onSubmit}>
         {/* TODO: add day/week/month range charts + stepping like SleepPage/HeartRatePage */}
        <label>
          Date
          <DateStepper value={date} onChange={requestDate} step={(iso, direction) => addDays(iso, direction * (view === 'week' ? 7 : 1))} disabled={pending} />
        </label>
        <div className="toolbar-actions">
          <RangeToggle value={view} onChange={setRange} ranges={['day', 'week']} />
          <TodayButton date={requestedDate} onToday={requestDate} disabled={pending || syncing} />
          <button type="submit" disabled={pending || syncing}>
            {pending ? 'Loading…' : 'Load'}
          </button>
          <UpdateNowButton onClick={updateNow} pending={pending || syncing} cooldownMs={cooldownMs} />
          <button type="button" className="ghost" onClick={() => void onSync()} disabled={pending || syncing}>
            {syncing ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      </form>

      <ErrorNote message={error} />

      <DataGapNote label="Weather" coverage={coverage} />

      {!pending && dayRows.length === 0 ? (
          <p className="empty">No Weather rows for {view === 'week' ? `${formatNumericDate(rangeStart, separator)} – ${formatNumericDate(rangeEnd, separator)}` : formatNumericDate(requestedDate, separator)}.</p>
      ) : null}

      {latest ? (
        <>
          <section className="card metrics">
            <p>
              <span>Station</span>
              <strong>{latest.stationname}</strong>
            </p>
            {isToday ? (
              <>
                <p>
                  <span>Weather</span>
                  <strong>{latest.weatherdescription ?? '—'}</strong>
                </p>
                <p>
                  <span>Wind</span>
                  <strong>
                    {latest.winddirection ?? '—'}
                    {latest.windspeed != null ? ` ${latest.windspeed.toFixed(1)} m/s` : ''}
                  </strong>
                </p>
                <p>
                  <span>Temperature</span>
                  <strong>{latest.temperature.toFixed(1)}°C</strong>
                </p>
                <p>
                  <span>Humidity</span>
                  <strong>{latest.humidity.toFixed(1)}%</strong>
                </p>
              </>
            ) : null}
            <details className="summary-toggle" open={showStats}>
              <summary onClick={() => setShowStats(!showStats)}>Show summary stats</summary>
              <p>
                <span>Average wind</span>
                <strong>
                  {avgOf(dayRows, 'windspeed') == null ? '—' : `${avgOf(dayRows, 'windspeed')!.toFixed(1)} m/s`}
                </strong>
              </p>
              <p>
                <span>Min / Max wind</span>
                <strong>
                  {minMaxOf(dayRows, 'windspeed') == null ? '—' : `${minMaxOf(dayRows, 'windspeed')!.min.toFixed(1)} / ${minMaxOf(dayRows, 'windspeed')!.max.toFixed(1)} m/s`}
                </strong>
              </p>
              <p>
                <span>Average temp</span>
                <strong>{avgOf(dayRows, 'temperature')!.toFixed(1)}°C</strong>
              </p>
              <p>
                <span>Min / Max temp</span>
                <strong>
                  {minMaxOf(dayRows, 'temperature')!.min.toFixed(1)} / {minMaxOf(dayRows, 'temperature')!.max.toFixed(1)} °C
                </strong>
              </p>
              <p>
                <span>Average humidity</span>
                <strong>{avgOf(dayRows, 'humidity')!.toFixed(1)}%</strong>
              </p>
              <p>
                <span>Min / Max humidity</span>
                <strong>
                  {minMaxOf(dayRows, 'humidity')!.min.toFixed(1)} / {minMaxOf(dayRows, 'humidity')!.max.toFixed(1)} %
                </strong>
              </p>
            </details>
            <p>
              <span>Rain (hour / 24h)</span>
              <strong>
                {fmt(latest.rainFallLastHour)} / {fmt(latest.rainFallLast24Hour)} mm
              </strong>
            </p>
            {isToday ? (
              <p>
                <span>Sun power</span>
                <strong>{latest.sunpower ?? '—'}</strong>
              </p>
            ) : null}
            <p>
              <span>Samples</span>
              <strong>{dayRows.length}</strong>
            </p>
            <p>
              <span>Coverage</span>
              <strong>{coveragePercent(coverage)}%</strong>
            </p>
          </section>
           <BuienradarCharts measurements={dayRows} range={view} />
        </>
      ) : null}
      </>
      )}
    </main>
  )
}

const emptyBuienradar: BuienradarMeasurement[] = []

function newest(rows: BuienradarMeasurement[]): BuienradarMeasurement {
  return rows.reduce((best, row) => (row.timestamp > best.timestamp ? row : best))
}

function avgOf(rows: BuienradarMeasurement[], key: 'windspeed' | 'temperature' | 'humidity'): number | null {
  if (rows.length === 0) return null
  const vals = rows.map(row => row[key]).filter((v): v is number => v != null)
  if (vals.length === 0) return null
  const sum = vals.reduce((t, v) => t + v, 0)
  return sum / vals.length
}

function minMaxOf(rows: BuienradarMeasurement[], key: 'windspeed' | 'temperature' | 'humidity'): { min: number; max: number } | null {
  const vals = rows.map(row => row[key]).filter((v): v is number => v != null)
  if (vals.length === 0) return null
  return { min: Math.min(...vals), max: Math.max(...vals) }
}

function fmt(value: number | null): string {
  if (value == null) return '—'
  return value.toFixed(1)
}
