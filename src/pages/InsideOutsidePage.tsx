import {useState} from 'react'
import {fetchBuienradarSeries} from '../api/buienradar.ts'
import {fetchRoomClimateDay, fetchRoomClimateRange} from '../api/climate.ts'
import {ApiError} from '../api/client.ts'
import {getAzureToken} from '../api/azure.ts'
import {AzureLoginForm} from '../AzureLoginForm.tsx'
import {DataGapNote} from '../DataGapNote.tsx'
import {ErrorNote} from '../ErrorNote.tsx'
import {DataSourceToggle} from '../DataSourceToggle.tsx'
import {RangeToggle} from '../RangeToggle.tsx'
import {useRange} from '../useRange.ts'
import {weekDates} from '../sleepMath.ts'
import {useDataSource} from '../dataSource.ts'
import {useAuth} from '../auth/AuthProvider.tsx'
import {IndoorOutdoorCharts} from '../charts/indoorOutdoor.tsx'
import {cacheKeys, dropCache, hasCache, loadCache, readCache, refreshScopes} from '../dataCache.ts'
import {DateStepper} from '../DateStepper.tsx'
import {addDays, appDayStart, formatNumericDate, todayLocal} from '../dates.ts'
import {useDateSeparator} from '../dateFormat.ts'
import {analyzeCoverage, coveragePercent, timestampsOf} from '../gaps.ts'
import type {BuienradarMeasurement} from '../types/buienradar.ts'
import type {RoomClimateMeasurement} from '../types/climate.ts'
import {TodayButton, UpdateNowButton} from '../RefreshButtons.tsx'
import {buienradarDay, buienradarRange, climateDay} from '../seriesCache.ts'
import {useDateState} from '../useDateState.ts'
import {liveMinuteMs, useLiveRefresh} from '../useLiveRefresh.ts'
import {useRequestedDate} from '../useRequestedDate.ts'
import {useNow} from '../useNow.ts'
import {GarminNav} from './NavBar.tsx'

export function InsideOutsidePage() {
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
  const indoorKey = view === 'week' ? cacheKeys.roomClimateRange(rangeStart, rangeEnd) : cacheKeys.roomClimate(requestedDate)
  const [azureToken, setAzureToken] = useState(getAzureToken)
  const [outdoor, setOutdoor] = useState<BuienradarMeasurement[]>(
    () => readCache<BuienradarMeasurement[]>(cacheKeys.buienradar)?.value ?? [],
  )
  const [indoor, setIndoor] = useDateState(
    requestedDate,
    (day) => readCache<RoomClimateMeasurement[]>(cacheKeys.roomClimate(day))?.value,
    [] as RoomClimateMeasurement[],
  )
  const [indoorError, setIndoorError] = useState<string | null>(null)
  const [outdoorError, setOutdoorError] = useState<string | null>(null)
  const now = useNow()
  const { pending, cooldownMs, updateNow } = useLiveRefresh(
    `${source}:${azureToken ?? ''}:${requestedDate}:${view}`,
    async ({ mode, isCurrent }) => {
      if (needsAzure && !azureToken) return
      const loadIndoor = () => view === 'week'
        ? fetchRoomClimateRange(new Date(appDayStart(rangeStart)).toISOString(), new Date(appDayStart(rangeEnd, 1) - 1).toISOString(), source)
        : fetchRoomClimateDay(requestedDate, source)
      const [indoorOutcome, outdoorOutcome] = await Promise.allSettled([
        loadCache(indoorKey, loadIndoor, {
          force: mode === 'manual',
          maxAge: mode === 'poll' ? 0 : liveMinuteMs,
        }),
        loadCache(cacheKeys.buienradar, () => fetchBuienradarSeries(source), {
          force: mode === 'manual',
          maxAge: mode === 'poll' ? 0 : liveMinuteMs,
        }),
      ])
      if (!isCurrent()) return

      if (needsAzure && indoorOutcome.status === 'rejected' && indoorOutcome.reason instanceof ApiError && indoorOutcome.reason.status === 401) {
        dropCache(indoorKey)
        setIndoor([])
        setAzureToken(null)
      }
      if (needsAzure && outdoorOutcome.status === 'rejected' && outdoorOutcome.reason instanceof ApiError && outdoorOutcome.reason.status === 401) {
        setOutdoor([])
        setAzureToken(null)
      }

      if (indoorOutcome.status === 'fulfilled') {
        setIndoor(indoorOutcome.value)
        setIndoorError(null)
      } else if (mode === 'poll' || hasCache(indoorKey)) {
        setIndoorError(indoorOutcome.reason instanceof ApiError ? indoorOutcome.reason.message : 'Could not load local room climate')
      } else {
        setIndoor([])
        setIndoorError(indoorOutcome.reason instanceof ApiError ? indoorOutcome.reason.message : 'Could not load local room climate')
      }

      if (outdoorOutcome.status === 'fulfilled') {
        setOutdoor(outdoorOutcome.value)
        setOutdoorError(null)
      } else if (mode === 'poll' || hasCache(cacheKeys.buienradar)) {
        setOutdoorError(outdoorOutcome.reason instanceof ApiError ? outdoorOutcome.reason.message : 'Could not load Buienradar')
      } else {
        setOutdoor([])
        setOutdoorError(outdoorOutcome.reason instanceof ApiError ? outdoorOutcome.reason.message : 'Could not load Buienradar')
      }
    },
    needsAzure && !azureToken ? null : liveMinuteMs,
    {
      scope: refreshScopes.sensors,
      warm: (!needsAzure || Boolean(azureToken)) && (hasCache(indoorKey) || hasCache(cacheKeys.buienradar)),
    },
  )

  const indoorDay = view === 'week' ? indoor : climateDay(indoor, requestedDate)
  const outdoorDay = view === 'week' ? buienradarRange(outdoor, dateRange) : buienradarDay(outdoor, requestedDate)

  const windowStart = appDayStart(rangeStart)
  const windowEnd = Math.min(appDayStart(rangeEnd, 1), now)
  const indoorCoverage = analyzeCoverage(timestampsOf(indoorDay), windowStart, windowEnd)
  const outdoorCoverage = analyzeCoverage(timestampsOf(outdoorDay), windowStart, windowEnd)

  const latestIndoor = indoorDay.length > 0 ? newestIndoor(indoorDay) : null
  const latestOutdoor = outdoorDay.length > 0 ? newestOutdoor(outdoorDay) : null

  return (
    <main className="page wide">
      <header className="topbar">
        <div>
          <h1>Inside / outside</h1>
          <GarminNav />
        </div>
        <div className="topbar-actions">
          <DataSourceToggle />
          <button type="button" className="ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      <p className="lede">Local ESP32 + SCD40 sensor room climate with Buienradar Heino temp/humidity correlation/comparison charts</p>

      {needsAzure && !azureToken ? (
        <AzureLoginForm onLoggedIn={setAzureToken} />
      ) : (
      <>
      <form className="toolbar" onSubmit={onSubmit}>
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

      <ErrorNote message={indoorError ? `Indoor: ${indoorError}` : null} />
      <ErrorNote message={outdoorError ? `Outdoor: ${outdoorError}` : null} />

      <DataGapNote label="Indoor" coverage={indoorCoverage} />
      <DataGapNote label="Outdoor" coverage={outdoorCoverage} />

      {!pending && indoorDay.length === 0 && outdoorDay.length === 0 ? (
        <p className="empty">No indoor or outdoor rows for {view === 'week' ? `${formatNumericDate(rangeStart, separator)} – ${formatNumericDate(rangeEnd, separator)}` : formatNumericDate(requestedDate, separator)}.</p>
      ) : null}

      {view === 'day' && requestedDate === todayLocal() && (latestIndoor || latestOutdoor) ? (
        <section className="card metrics">
          <p>
            <span>Indoor temp</span>
            <strong>{latestIndoor ? `${latestIndoor.temperature.toFixed(1)}°C` : '—'}</strong>
          </p>
          <p>
            <span>Outdoor temp</span>
            <strong>{latestOutdoor ? `${latestOutdoor.temperature.toFixed(1)}°C` : '—'}</strong>
          </p>
          <p>
            <span>Indoor humidity</span>
            <strong>{latestIndoor ? `${latestIndoor.humidity.toFixed(1)}%` : '—'}</strong>
          </p>
          <p>
            <span>Outdoor humidity</span>
            <strong>{latestOutdoor ? `${latestOutdoor.humidity.toFixed(1)}%` : '—'}</strong>
          </p>
          <p>
            <span>Indoor coverage</span>
            <strong>{coveragePercent(indoorCoverage)}%</strong>
          </p>
          <p>
            <span>Outdoor coverage</span>
            <strong>{coveragePercent(outdoorCoverage)}%</strong>
          </p>
        </section>
      ) : null}

      <IndoorOutdoorCharts indoor={indoorDay} outdoor={outdoorDay} multiDay={view === 'week'} />
      </>
      )}
    </main>
  )
}

function newestIndoor(rows: RoomClimateMeasurement[]): RoomClimateMeasurement {
  return rows.reduce((best, row) => (row.timestamp > best.timestamp ? row : best))
}

function newestOutdoor(rows: BuienradarMeasurement[]): BuienradarMeasurement {
  return rows.reduce((best, row) => (row.timestamp > best.timestamp ? row : best))
}
