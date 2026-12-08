import {useState} from 'react'
import {fetchRoomClimateDay, fetchRoomClimateRange} from '../api/climate.ts'
import {getAzureToken} from '../api/azure.ts'
import {ApiError} from '../api/client.ts'
import {AzureLoginForm} from '../AzureLoginForm.tsx'
import {DataGapNote} from '../DataGapNote.tsx'
import {ErrorNote} from '../ErrorNote.tsx'
import {DataSourceToggle} from '../DataSourceToggle.tsx'
import {RangeToggle} from '../RangeToggle.tsx'
import {useRange} from '../useRange.ts'
import {weekDates} from '../sleepMath.ts'
import {useDataSource} from '../dataSource.ts'
import {useAuth} from '../auth/AuthProvider.tsx'
import {RoomClimateCharts} from '../charts/roomClimate.tsx'
import {cacheKeys, dropCache, hasCache, loadCache, readCache, refreshScopes} from '../dataCache.ts'
import {DateStepper} from '../DateStepper.tsx'
import {addDays, appDayStart, formatSlashDate, todayLocal} from '../dates.ts'
import {analyzeCoverage, coveragePercent, timestampsOf} from '../gaps.ts'
import type {RoomClimateMeasurement} from '../types/climate.ts'
import {TodayButton, UpdateNowButton} from '../RefreshButtons.tsx'
import {liveMinuteMs, useLiveRefresh} from '../useLiveRefresh.ts'
import {useRequestedDate} from '../useRequestedDate.ts'
import {useNow} from '../useNow.ts'
import {GarminNav} from './NavBar.tsx'

export function ClimatePage() {
  const { logout } = useAuth()
  const source = useDataSource()
  const needsAzure = source === 'prod'
  const { date, requestedDate, onSubmit, requestDate } = useRequestedDate()
  const [rangeParam, setRange] = useRange('day')
  const view = rangeParam === 'week' ? 'week' : 'day'
  const dateRange = view === 'week' ? weekDates(requestedDate) : [requestedDate]
  const rangeStart = dateRange[0]
  const rangeEnd = dateRange[dateRange.length - 1]
  const cacheKey = view === 'week'
    ? cacheKeys.roomClimateRange(rangeStart, rangeEnd)
    : cacheKeys.roomClimate(requestedDate)
  const [azureToken, setAzureToken] = useState(getAzureToken)
  const [rows, setRows] = useState<RoomClimateMeasurement[] | null>(() => {
    const cached = readCache<RoomClimateMeasurement[]>(cacheKeys.roomClimate(requestedDate))
    return cached?.value ?? null
  })
  const [error, setError] = useState<string | null>(null)
  const now = useNow()
  const warm = (!needsAzure || Boolean(azureToken)) && hasCache(cacheKey)

  const { pending, cooldownMs, updateNow } = useLiveRefresh(
    `${source}:${azureToken ?? ''}:${requestedDate}:${view}`,
    async ({ mode, isCurrent }) => {
      if (needsAzure && !azureToken) return
      const load = () => view === 'week'
        ? fetchRoomClimateRange(new Date(appDayStart(rangeStart)).toISOString(), new Date(appDayStart(rangeEnd, 1) - 1).toISOString(), source)
        : fetchRoomClimateDay(requestedDate, source)
      try {
        const result = await loadCache(cacheKey, load, {
          force: mode === 'manual',
          maxAge: mode === 'poll' ? 0 : liveMinuteMs,
        })
        if (!isCurrent()) return
        setRows(result)
        setError(null)
      } catch (caught) {
        if (!isCurrent()) return
        if (needsAzure && caught instanceof ApiError && caught.status === 401) {
          dropCache(cacheKey)
          setRows(null)
          setAzureToken(null)
          setError('Azure session expired. Sign in again.')
          return
        }
        if (mode === 'initial' && !hasCache(cacheKey)) setRows(null)
        setError(caught instanceof ApiError ? caught.message : 'Could not load room climate')
      }
    },
    needsAzure && !azureToken ? null : liveMinuteMs,
    { scope: refreshScopes.sensors, warm },
  )

  const dayRows = rows ?? emptyClimate
  const windowStart = appDayStart(rangeStart)
  const windowEnd = Math.min(appDayStart(rangeEnd, 1), now)
  const coverage = analyzeCoverage(timestampsOf(dayRows), windowStart, windowEnd)

  return (
    <main className="page wide">
      <header className="topbar">
        <div>
          <h1>Room climate</h1>
          <GarminNav />
        </div>
        <div className="topbar-actions">
          <DataSourceToggle />
          <button type="button" className="ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      <p className="lede">Room climate measurements from ESP32 + SCD40 sensor</p>

      {needsAzure && !azureToken ? (
        <AzureLoginForm onLoggedIn={setAzureToken} />
      ) : (
        <>
          <form className="toolbar" onSubmit={onSubmit}>
        {/* TODO: add day/week/month range charts + stepping like SleepPage/HeartRatePage*/}
            <label>
              Date
              <DateStepper value={date} onChange={requestDate} step={(iso, direction) => addDays(iso, direction * (view === 'week' ? 7 : 1))} disabled={pending} />
            </label>
            <div className="toolbar-actions">
              <RangeToggle value={view} onChange={setRange} ranges={['day', 'week']} />
              <TodayButton date={requestedDate} onToday={requestDate} disabled={pending} />
              <button type="submit" disabled={pending}>
                {pending ? 'Loading…' : 'Load'}
              </button>
              <UpdateNowButton onClick={updateNow} pending={pending} cooldownMs={cooldownMs} />
            </div>
          </form>

          <ErrorNote message={error} />

          <DataGapNote label="Room climate" coverage={coverage} />

          {!pending && dayRows.length === 0 ? (
             <p className="empty">No room climate rows for {view === 'week' ? `${formatSlashDate(rangeStart)} – ${formatSlashDate(rangeEnd)}` : formatSlashDate(requestedDate)}.</p>
          ) : null}

          {dayRows.length > 0 ? (
            <>
              {view === 'day' && requestedDate === todayLocal() && Math.round(newest(dayRows).cO2) >= 800 ? (
                <p className={Math.round(newest(dayRows).cO2) >= 1200 ? 'warning warning-strong' : 'warning'}>
                  CO₂ is {Math.round(newest(dayRows).cO2)} ppm. Open a window or door.
                </p>
              ) : null}
              <section className="card metrics">
                <p>
                  <span>Samples</span>
                  <strong>{dayRows.length}</strong>
                </p>
                <p>
                  <span>Coverage</span>
                  <strong>{coveragePercent(coverage)}%</strong>
                </p>
                <p>
                  <span>Latest CO₂</span>
                  <strong>{Math.round(newest(dayRows).cO2)}</strong>
                </p>
                <p>
                  <span>Latest temp</span>
                  <strong>{newest(dayRows).temperature.toFixed(1)}°C</strong>
                </p>
                <p>
                  <span>Latest humidity</span>
                  <strong>{newest(dayRows).humidity.toFixed(1)}%</strong>
                </p>
              </section>
              <RoomClimateCharts measurements={dayRows} multiDay={view === 'week'} />
            </>
          ) : null}
        </>
      )}
    </main>
  )
}

const emptyClimate: RoomClimateMeasurement[] = []

function newest(rows: RoomClimateMeasurement[]): RoomClimateMeasurement {
  return rows.reduce((best, row) => (row.timestamp > best.timestamp ? row : best))
}
