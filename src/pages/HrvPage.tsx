import {useState} from 'react'
import {getDailyHrv, getGarminDays} from '../api/garmin.ts'
import {ApiError} from '../api/client.ts'
import {useAuth} from '../auth/AuthProvider.tsx'
import {DayGapNote} from '../DayGapNote.tsx'
import {ErrorNote} from '../ErrorNote.tsx'
import type {DailyHRV, GarminDay} from '../types/garmin.ts'
import {HrvChart} from '../charts/hrv.tsx'
import {cacheKeys, cachedSlice, hasCache, loadCache, readCache, refreshScopes} from '../dataCache.ts'
import {DateStepper} from '../DateStepper.tsx'
import {formatSlashDateUS, fromIsoDate, isoWeek} from '../dates.ts'
import {monthDates, weekDates} from '../sleepMath.ts'
import {publishGarminDays} from '../garminCache.ts'
import {TodayButton, UpdateNowButton} from '../RefreshButtons.tsx'
import {RangeToggle} from '../RangeToggle.tsx'
import {useDateState} from '../useDateState.ts'
import {liveSlowMs, useLiveRefresh} from '../useLiveRefresh.ts'
import {useRange} from '../useRange.ts'
import {useRequestedDate} from '../useRequestedDate.ts'
import {GarminNav} from './NavBar.tsx'

function formatHrvStatus(status: string | null): string {
  return status ?? '—'
}

function hrvStatusClass(status: string | null): string {
  return `hrv-status hrv-status-${(status ?? 'unknown').toLowerCase()}`
}

export function HrvPage() {
  const { logout } = useAuth()
  const { date, requestedDate, onSubmit, requestDate } = useRequestedDate()
  const [range, setRange, stepDate] = useRange('day')
  const [data, setData] = useDateState(
    requestedDate,
    (day) => readCache<DailyHRV | null>(cacheKeys.hrv(day))?.value,
    null,
  )
  const [error, setError] = useState<string | null>(null)
  const [days, setDays] = useState<GarminDay[]>(() => readCache<GarminDay[]>(cacheKeys.garminDays)?.value ?? [])
  const empty = hasCache(cacheKeys.hrv(requestedDate)) && data === null

  const hrvDates = range === 'week' ? weekDates(requestedDate) : range === 'month' ? monthDates(requestedDate) : [requestedDate]
  const hrTitle =
    range === 'month'
      ? `HRV for ${fromIsoDate(requestedDate).toLocaleString(undefined, { month: 'long' })}`
      : range === 'week'
        ? `HRV for Week ${isoWeek(requestedDate)}`
        : 'HRV'
  const hrvSamples = cachedSlice(days, `hrv-samples:${range}:${requestedDate}`, () =>
    days.flatMap((day) => hrvDates.includes(day.date) ? day.hrv?.samples ?? [] : []),
  )
  const periodTrendDays = days.filter((day) => hrvDates.includes(day.date) && day.hrv)
  const periodTrendDates = new Set(periodTrendDays.map((day) => day.date))
  const daySleepWindow = cachedSlice(days, `hrv-sleep-window:${requestedDate}`, () => {
    const sleep = days.find((day) => day.date === requestedDate)?.sleep
    if (!sleep) return []
    const start = new Date(sleep.startGMT).getTime()
    const end = new Date(sleep.endGMT).getTime()
    return Number.isFinite(start) && Number.isFinite(end) && end > start ? [{ start, end }] : []
  })

  const { pending, cooldownMs, updateNow } = useLiveRefresh(
    requestedDate,
    async ({ mode, isCurrent }) => {
      const [hrvOutcome, daysOutcome] = await Promise.allSettled([
        loadCache(cacheKeys.hrv(requestedDate), () => getDailyHrv(requestedDate), {
          force: mode === 'manual',
          maxAge: mode === 'poll' ? 0 : liveSlowMs,
        }),
        loadCache(cacheKeys.garminDays, async () => (await getGarminDays()) ?? [], {
          force: mode === 'manual',
          maxAge: liveSlowMs,
        }),
      ])
      if (!isCurrent()) return

      const overwrite = mode !== 'initial'
      if (daysOutcome.status === 'fulfilled') {
        publishGarminDays(daysOutcome.value, overwrite)
        setDays(daysOutcome.value)
      } else if (!hasCache(cacheKeys.garminDays)) {
        setDays([])
      }

      if (hrvOutcome.status === 'fulfilled') {
        setData(hrvOutcome.value)
        setError(null)
      } else if (mode === 'poll' || hasCache(cacheKeys.hrv(requestedDate))) {
        const cached = readCache<DailyHRV | null>(cacheKeys.hrv(requestedDate))
        if (cached) setData(cached.value)
        setError(hrvOutcome.reason instanceof ApiError ? hrvOutcome.reason.message : 'Could not load HRV')
      } else {
        setData(null)
        setError(hrvOutcome.reason instanceof ApiError ? hrvOutcome.reason.message : 'Could not load HRV')
      }
    },
    liveSlowMs,
    { scope: refreshScopes.garmin, warm: hasCache(cacheKeys.hrv(requestedDate)) || hasCache(cacheKeys.garminDays) },
  )

  return (
    <main className="page wide">
      <header className="topbar">
        <div>
          <h1>HRV</h1>
          <GarminNav />
        </div>
        <button type="button" className="ghost" onClick={logout}>
          Log out
        </button>
      </header>

      <form className="toolbar" onSubmit={onSubmit}>
        <label>
          Date
          <DateStepper value={date} onChange={requestDate} step={stepDate} disabled={pending} />
        </label>
        <div className="toolbar-actions">
          <TodayButton date={requestedDate} onToday={requestDate} disabled={pending} />
          <button type="submit" disabled={pending}>
            {pending ? 'Loading…' : 'Load'}
          </button>
          <UpdateNowButton onClick={updateNow} pending={pending} cooldownMs={cooldownMs} />
        </div>
        <RangeToggle value={range} onChange={setRange} />
      </form>

      <ErrorNote message={error} />
      <DayGapNote
        label="HRV"
        dates={range === 'day' ? [] : hrvDates}
        has={(day) => periodTrendDates.has(day)}
      />

      {range === 'day' ? (
        <>
          {empty && !error ? (
            <p className="empty">
              No HRV row for {requestedDate} (204). HRV is only stored for days that also have sleep data.
            </p>
          ) : null}

          {data ? (
            <>
              <HrvChart samples={data.samples} sleepWindows={daySleepWindow} title="HRV samples" />

              <section className="card metrics">
                <p>
                  <span>Date</span>
                  <strong>{formatSlashDateUS(data.date)}</strong>
                </p>
                <p>
                  <span>Avg overnight HRV</span>
                  <strong>{data.avgOvernightHrv == null ? '—' : `${data.avgOvernightHrv.toFixed(0)} ms`}</strong>
                </p>
                <p>
                  <span>Status</span>
                  <strong className={hrvStatusClass(data.status)}>{formatHrvStatus(data.status)}</strong>
                </p>
                <p>
                  <span>Samples</span>
                  <strong>{data.samples.length}</strong>
                </p>
              </section>

              {data.samples.length > 0 ? (
                <section className="card samples">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Time</th>
                        <th scope="col">HRV (ms)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.samples.map((sample) => (
                        <tr key={sample.timestamp}>
                          <td>{new Date(sample.timestamp).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}</td>
                          <td>{sample.value.toFixed(0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              ) : null}
            </>
          ) : null}
        </>
      ) : (
        <HrvChart samples={hrvSamples} multiDay title={hrTitle} />
      )}
    </main>
  )
}
