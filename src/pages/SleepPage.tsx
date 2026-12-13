import {useState} from 'react'
import {getAwakeWindow, getDailySleep, getGarminDays} from '../api/garmin.ts'
import {ApiError} from '../api/client.ts'
import {useAuth} from '../auth/AuthProvider.tsx'
import {DayGapNote} from '../DayGapNote.tsx'
import {ErrorNote} from '../ErrorNote.tsx'
import type {AwakeWindow, DailySleep, GarminDay} from '../types/garmin.ts'
import {HrvChart} from '../charts/hrv.tsx'
import {SleepStagesChart, SleepWeekChart} from '../charts/sleep.tsx'
import {formatDayTime} from '../charts/timeAxis.ts'
import {cacheKeys, cachedSlice, hasCache, loadCache, readCache, refreshScopes} from '../dataCache.ts'
import {DateStepper} from '../DateStepper.tsx'
import {fromIsoDate, formatSeconds, formatSlashDateUS, isoWeek} from '../dates.ts'
import {publishGarminDays} from '../garminCache.ts'
import {monthDates, sleepByDate, weekDates} from '../sleepMath.ts'
import {TodayButton, UpdateNowButton} from '../RefreshButtons.tsx'
import {RangeToggle} from '../RangeToggle.tsx'
import {useDateState} from '../useDateState.ts'
import {liveSlowMs, useLiveRefresh} from '../useLiveRefresh.ts'
import {useRange} from '../useRange.ts'
import {useRequestedDate} from '../useRequestedDate.ts'
import {GarminNav} from './NavBar.tsx'

function formatTimestamp(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleString(undefined, { hour12: false }).replace(',', '')
}

function formatTimeSpan(value: string): string {
  const match = /^(?:(\d+)\.)?(\d{1,2}):(\d{2}):(\d{2})/.exec(value)
  if (!match) return value
  const days = Number(match[1] ?? 0)
  const hours = Number(match[2])
  const minutes = Number(match[3])
  if (days > 0) return `${days}d ${hours}h ${String(minutes).padStart(2, '0')}m`
  return `${hours}h ${String(minutes).padStart(2, '0')}m`
}

function loadErrorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError) return caught.message
  return fallback
}

export function SleepPage() {
  const { logout } = useAuth()
  const { date, requestedDate, onSubmit, requestDate } = useRequestedDate()
  const [range, setRange, stepDate] = useRange('day')
  const [data, setData] = useDateState(
    requestedDate,
    (day) => readCache<DailySleep | null>(cacheKeys.sleep(day))?.value,
    null,
  )
  const [awake, setAwake] = useDateState(
    requestedDate,
    (day) => readCache<AwakeWindow | null>(cacheKeys.awake(day))?.value,
    null,
  )
  const [error, setError] = useState<string | null>(null)
  const [awakeError, setAwakeError] = useState<string | null>(null)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [days, setDays] = useState<GarminDay[]>(() => readCache<GarminDay[]>(cacheKeys.garminDays)?.value ?? [])
  const empty = hasCache(cacheKeys.sleep(requestedDate)) && data === null

  const { pending, cooldownMs, updateNow } = useLiveRefresh(
    requestedDate,
    async ({ mode, isCurrent }) => {
      const [sleepOutcome, awakeOutcome, daysOutcome] = await Promise.allSettled([
        loadCache(cacheKeys.sleep(requestedDate), () => getDailySleep(requestedDate), {
          force: mode === 'manual',
          maxAge: liveSlowMs,
        }),
        loadCache(cacheKeys.awake(requestedDate), () => getAwakeWindow(requestedDate), {
          force: mode === 'manual',
          maxAge: liveSlowMs,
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
        setHistoryError(null)
      } else {
        setHistoryError(loadErrorMessage(daysOutcome.reason, 'Could not load Garmin history'))
      }

      if (sleepOutcome.status === 'fulfilled') {
        setData(sleepOutcome.value)
        setError(null)
      } else if (hasCache(cacheKeys.sleep(requestedDate))) {
        const cached = readCache<DailySleep | null>(cacheKeys.sleep(requestedDate))
        if (cached) setData(cached.value)
        setError(loadErrorMessage(sleepOutcome.reason, 'Could not load sleep'))
      } else {
        setData(null)
        setError(loadErrorMessage(sleepOutcome.reason, 'Could not load sleep'))
      }

      if (awakeOutcome.status === 'fulfilled') {
        setAwake(awakeOutcome.value)
        setAwakeError(null)
      } else if (hasCache(cacheKeys.awake(requestedDate))) {
        setAwakeError(loadErrorMessage(awakeOutcome.reason, 'Could not load awake window'))
      } else {
        setAwake(null)
        setAwakeError(loadErrorMessage(awakeOutcome.reason, 'Could not load awake window'))
      }

    },
    null,
    {
      scope: refreshScopes.garmin,
      warm: hasCache(cacheKeys.sleep(requestedDate)) || hasCache(cacheKeys.awake(requestedDate)) || hasCache(cacheKeys.garminDays),
    },
  )

  const periodNights = cachedSlice(days, `sleep-nights:${range}:${requestedDate}`, () => {
    const map = sleepByDate(days)
    const dates = range === 'month' ? monthDates(requestedDate) : weekDates(requestedDate)
    return dates.map((iso) => ({ date: iso, sleep: map.get(iso) ?? null }))
  })
  const periodTitle =
    range === 'month'
      ? `Sleep for ${fromIsoDate(requestedDate).toLocaleString(undefined, { month: 'long' })}`
      : `Sleep for Week ${isoWeek(requestedDate)}`
  const periodSleepDates = new Set(periodNights.filter((night) => night.sleep).map((night) => night.date))
  const dayHrv = days.find((day) => day.date === requestedDate)?.hrv ?? null
  const periodHrvSamples = cachedSlice(days, `sleep-hrv:${range}:${requestedDate}`, () => {
    if (range === 'day') return []
    const dates = new Set(periodNights.map((night) => night.date))
    return days.flatMap((day) => dates.has(day.date) ? day.hrv?.samples ?? [] : [])
  })
  const sleepStart = data ? Date.parse(data.startGMT) : NaN
  const sleepEnd = data ? Date.parse(data.endGMT) : NaN
  const sleepWindows = sleepEnd > sleepStart ? [{ start: sleepStart, end: sleepEnd }] : []

  return (
    <main className="page wide">
      <header className="topbar">
        <div>
          <h1>Sleep</h1>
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

      <ErrorNote message={error && error === awakeError ? error : error ? `Sleep: ${error}` : null} />
      <ErrorNote message={awakeError && awakeError !== error ? `Awake window: ${awakeError}` : null} />
      <ErrorNote message={historyError && historyError !== error && historyError !== awakeError ? `Garmin history: ${historyError}` : null} />
      <DayGapNote
        label="Sleep"
        dates={range === 'day' ? [] : periodNights.map((night) => night.date)}
        has={(day) => periodSleepDates.has(day)}
      />

      {range !== 'day' ? (
        <>
          <SleepWeekChart
            nights={periodNights}
            selected={requestedDate}
            onSelect={requestDate}
            title={periodTitle}
            monthView={range === 'month'}
          />
          {hasCache(cacheKeys.garminDays) ? <HrvChart samples={periodHrvSamples} multiDay title="Overnight HRV" /> : null}
        </>
      ) : null}

      {range === 'day' ? (
        <>
          {empty && !error ? (
            <p className="empty">
              No sleep row for {requestedDate} (204). Try another date, or sync / seed Garmin sleep.
            </p>
          ) : null}

          {data ? (
            <>
              <SleepStagesChart sleep={data} />
              <section className="card metrics">
                <p>
                  <span>Date</span>
                  <strong>{formatSlashDateUS(data.date)}</strong>
                </p>
                <p>
                  <span>Start (local)</span>
                  <strong>{formatTimestamp(data.startLocal)}</strong>
                </p>
                <p>
                  <span>End (local)</span>
                  <strong>{formatTimestamp(data.endLocal)}</strong>
                </p>
                <p>
                  <span>Sleep time</span>
                  <strong>{formatSeconds(data.sleepTimeSeconds)}</strong>
                </p>
                <p>
                  <span>Deep</span>
                  <strong>{formatSeconds(data.deepSleepSeconds)}</strong>
                </p>
                <p>
                  <span>Light</span>
                  <strong>{formatSeconds(data.lightSleepSeconds)}</strong>
                </p>
                <p>
                  <span>REM</span>
                  <strong>{formatSeconds(data.remSleepSeconds)}</strong>
                </p>
                <p>
                  <span>Awake in bed</span>
                  <strong>{formatSeconds(data.awakeSleepSeconds)}</strong>
                </p>
                <p>
                  <span>Avg heart rate</span>
                  <strong>{data.avgHeartRate}</strong>
                </p>
                <p>
                  <span>Avg sleep stress</span>
                  <strong>{data.avgSleepStress}</strong>
                </p>
                {dayHrv ? (
                  <>
                    <p>
                      <span>Avg overnight HRV</span>
                      <strong>{dayHrv.avgOvernightHrv == null ? '—' : `${dayHrv.avgOvernightHrv.toFixed(0)} ms`}</strong>
                    </p>
                    <p>
                      <span>HRV status</span>
                      <strong className={`hrv-status hrv-status-${(dayHrv.status ?? 'unknown').toLowerCase()}`}>
                        {dayHrv.status ?? '—'}
                      </strong>
                    </p>
                  </>
                ) : null}
              </section>
            </>
          ) : null}

          {dayHrv ? (
            <>
              <HrvChart samples={dayHrv.samples} sleepWindows={sleepWindows} title="Overnight HRV" />
              {dayHrv.samples.length > 0 ? (
                <details className="card samples">
                  <summary>HRV readings ({dayHrv.samples.length})</summary>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Time</th>
                        <th scope="col">HRV (ms)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dayHrv.samples.map((sample) => (
                        <tr key={sample.timestamp}>
                          <td>{formatDayTime(Date.parse(sample.timestamp))}</td>
                          <td>{sample.value.toFixed(0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              ) : null}
            </>
          ) : null}

          {awake ? (
            <section className="card metrics">
              <p>
                <span>Awake window</span>
                <strong>
                  {formatSlashDateUS(awake.priorSleepID)} → {formatSlashDateUS(awake.subsequentSleepID)}
                </strong>
              </p>
              <p>
                <span>From</span>
                <strong>{formatTimestamp(awake.startLocal)}</strong>
              </p>
              <p>
                <span>Until</span>
                <strong>{formatTimestamp(awake.endLocal)}</strong>
              </p>
              <p>
                {/* TODO Duration or Awake for */}
                <span>Awake for</span>
                <strong>{formatTimeSpan(awake.duration)}</strong>
              </p>
            </section>
          ) : null}

          {data && !awake && !awakeError ? (
            <p className="empty">No awake window for {requestedDate} (204). Needs the previous night's sleep row.</p>
          ) : null}
        </>
      ) : null}
    </main>
  )
}
