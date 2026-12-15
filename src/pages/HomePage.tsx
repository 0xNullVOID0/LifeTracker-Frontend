import {useEffect, useMemo, useState} from 'react'
import {useNavigate, useSearchParams} from 'react-router-dom'
import {getGarminDays} from '../api/garmin.ts'
import {ApiError} from '../api/client.ts'
import {useAuth} from '../auth/AuthProvider.tsx'
import {ErrorNote} from '../ErrorNote.tsx'
import {HeartRateChart, HeartRateTrendChart, type SleepWindow} from '../charts/heartRate.tsx'
import {HrvChart, HrvTrendChart} from '../charts/hrv.tsx'
import {SleepStagesChart, SleepWeekChart} from '../charts/sleep.tsx'
import {StressTrendChart} from '../charts/stress.tsx'
import {cacheKeys, cachedSlice, hasCache, loadCache, readCache, refreshScopes} from '../dataCache.ts'
import {publishGarminDays} from '../garminCache.ts'
import {DateStepper} from '../DateStepper.tsx'
import {addDays, formatLocalTimestamp, formatSeconds, localDayStart, startOfMonth, startOfWeek, todayLocal} from '../dates.ts'
import {analyzeCoverage, formatCoverageGap, missingDates, partialDayGap, timestampsOf} from '../gaps.ts'
import {RangeToggle} from '../RangeToggle.tsx'
import {TodayButton, UpdateNowButton} from '../RefreshButtons.tsx'
import {SyncPopout} from '../SyncPopout.tsx'
import {liveMinuteMs, liveSlowMs, useLiveRefresh} from '../useLiveRefresh.ts'
import {
  activeSleep,
  awakeSince,
  monthDates,
  recommendedTimes,
  sleepByDate,
  sleepStatsForDates,
  weekDates,
  AWAKE_CAP_SECONDS,
  AWAKE_INACCURATE_SECONDS,
} from '../sleepMath.ts'
import type {DailySleep, GarminDay} from '../types/garmin.ts'
import {type Range} from '../range.ts'
import {useRange} from '../useRange.ts'
import {useRequestedDate} from '../useRequestedDate.ts'
import {useEnv} from '../useEnv.ts'
import {useDataSource} from '../dataSource.ts'
import {GarminNav} from './NavBar.tsx'
import {HomeClimate, HomeSection} from './HomeSections.tsx'
import {StoredWeeks} from './StoredWeeks.tsx'
import {MonthChartDates} from '../charts/timeAxis.ts'

function sleepWindowFromSleep(sleep: DailySleep): SleepWindow | null {
  const start = new Date(sleep.startLocal).getTime()
  const end = new Date(sleep.endLocal).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return null
  return { start, end }
}

export function HomePage() {
  const { logout } = useAuth()
  const { date, requestedDate, onSubmit, requestDate } = useRequestedDate()
  const { demo, environment, ready: envReady } = useEnv()

  // Live Garmin syncing is only allowed against a Development backend
  // staging and production (and any other environment) disable the Sync range button
  const syncDisabledReason = !envReady ? 'Checking environment…' : environment === 'Development'
      ? null : environment === 'Unknown'
        ? 'Syncing is only available in local development'
        : `Syncing is only available in Development (this is ${environment})`
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedSource = useDataSource()
  const citedSource = searchParams.get('climateSource')
  const climateSource = citedSource === 'local' || citedSource === 'prod' ? citedSource : selectedSource
  const [range, setRange, stepDate] = useRange('day')
  const [days, setDays] = useState<GarminDay[]>(() => readCache<GarminDay[]>(cacheKeys.garminDays)?.value ?? [])
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const { pending: activityLoading, cooldownMs, updateNow } = useLiveRefresh(
    requestedDate,
    async ({ mode, isCurrent }) => {
      const [daysOutcome] = await Promise.allSettled([
        mode === 'poll'
          ? Promise.resolve(null)
          : loadCache(cacheKeys.garminDays, async () => (await getGarminDays()) ?? [], {
              force: mode === 'manual',
              maxAge: liveSlowMs,
            }),
      ])
      if (!isCurrent()) return

      if (mode === 'poll') return

      if (daysOutcome.status === 'fulfilled' && daysOutcome.value) {
        publishGarminDays(daysOutcome.value, mode !== 'initial')
        setDays(daysOutcome.value)
        setError(null)
      } else if (daysOutcome.status === 'rejected') {
        if (!hasCache(cacheKeys.garminDays)) setDays([])
        setError(daysOutcome.reason instanceof ApiError ? daysOutcome.reason.message : 'Could not load Garmin days')
      }
    },
    liveMinuteMs,
    { scope: refreshScopes.home, warm:  hasCache(cacheKeys.garminDays) },
  )

  const dates = useMemo(() => {
    if (range === 'day') return [requestedDate]
    if (range === 'month') return monthDates(requestedDate)
    return weekDates(requestedDate)
  }, [range, requestedDate])

  const stats = useMemo(() => sleepStatsForDates(days, dates), [days, dates])
  const overviewNights = cachedSlice(days, `home-nights:${range}:${requestedDate}`, () => {
    const map = sleepByDate(days)
    const list = range === 'month' ? monthDates(requestedDate) : weekDates(requestedDate)
    return list.map((iso) => ({ date: iso, sleep: map.get(iso) ?? null }))
  })

  const sleeping = activeSleep(days, now)
  const wake = awakeSince(days, now)
  const recommended = wake ? recommendedTimes(wake) : null
  const awakeSeconds = !sleeping && wake
    ? Math.min(AWAKE_CAP_SECONDS, Math.floor((now.getTime() - wake.getTime()) / 1000))
    : null
  const awakeInaccurate = awakeSeconds != null && awakeSeconds > AWAKE_INACCURATE_SECONDS

  const heartDates = range === 'month' ? [] : dates
  const heartSamples = cachedSlice(days, `home-heart-samples:${range}:${requestedDate}`, () =>
    days.flatMap((day) => (heartDates.includes(day.date) ? day.heartRate?.samples ?? [] : [])),
  )
  const heartSleepWindows = cachedSlice(days, `home-heart-windows:${range}:${requestedDate}`, () => {
    const sleepDates = new Set<string>()
    for (const iso of heartDates) {
      sleepDates.add(iso)
      sleepDates.add(addDays(iso, 1))
    }
    return [...sleepDates].flatMap((iso): SleepWindow[] => {
      const sleep = days.find((day) => day.date === iso)?.sleep
      const window = sleep ? sleepWindowFromSleep(sleep) : null
      return window ? [window] : []
    })
  })
  const heartRateTrendDays = cachedSlice(days, `home-heart-trend:${range}:${requestedDate}`, () =>
    days.filter((day) => dates.includes(day.date) && day.heartRate),
  )
  const heartStats = heartRateTrendDays.reduce((stats, {heartRate}) => {
    if (heartRate) {
      if (Number.isFinite(heartRate.min)) stats.min = Math.min(stats.min, heartRate.min)
      if (Number.isFinite(heartRate.max)) stats.max = Math.max(stats.max, heartRate.max)
      stats.samples += heartRate.samples?.length ?? 0
    }
    return stats
  }, {min: Infinity, max: -Infinity, samples: 0})
  const sleepNightDates = new Set(overviewNights.filter((night) => night.sleep).map((night) => night.date))
  const heartTrendDateSet = new Set(heartRateTrendDays.map((day) => day.date))
  const heartWindowStart = heartDates.length > 0 ? localDayStart(heartDates[0]) : 0
  const heartWindowEnd = heartDates.length > 0
    ? Math.min(localDayStart(heartDates[heartDates.length - 1], 1), now.getTime())
    : 0
  const heartCoverage = heartSamples.length > 0
    ? analyzeCoverage(timestampsOf(heartSamples), heartWindowStart, heartWindowEnd)
    : null
    
  // A missing whole day already shows in the day note don't also report it as one giant intraday "gap"
  // Only surface sample gaps when every day has data
  const heartMissingDayCount = missingDates(heartDates, (day) => heartTrendDateSet.has(day)).missing.length

  const day = range === 'day' ? days.find((day) => day.date === requestedDate) : undefined
  const daySleep = day?.sleep
  const dayHrv = day?.hrv
  const hrvSampleDays = cachedSlice(days, `home-hrv-days:${range}:${requestedDate}`, () =>
    days.filter((day) => dates.includes(day.date) && day.hrv?.samples.length),
  )
  const hrvAverageDays = cachedSlice(days, `home-hrv-average:${range}:${requestedDate}`, () =>
    days.filter((day) => dates.includes(day.date) && day.hrv?.avgOvernightHrv != null),
  )
  const hasSleep = range === 'day' ? Boolean(daySleep) : sleepNightDates.size > 0
  const emptyStatus = activityLoading ? 'Loading…' : error ? 'Could not load Garmin data' : 'No data for this period'
  const stressDays = cachedSlice(days, `home-stress:${range}:${requestedDate}`, () =>
    days.filter((day) => dates.includes(day.date) && (day.stress?.average != null || day.stress?.max != null)),
  )
  const hrvDates = new Set([...hrvSampleDays, ...hrvAverageDays].map((day) => day.date))
  const hasSleepOn = (date: string) => sleepNightDates.has(date)
  const hasHrvOn = (date: string) => hrvDates.has(date)
  const sameSleepGaps = missingDates(dates, hasSleepOn).missing.join() === missingDates(dates, hasHrvOn).missing.join()
  const sleepGaps = sameSleepGaps ? partialDayGap('Sleep & HRV', dates, hasSleepOn) :
    [partialDayGap('Sleep', dates, hasSleepOn), partialDayGap('HRV', dates, hasHrvOn)].filter(Boolean).join('\n')
  const stressDates = new Set(stressDays.map((day) => day.date))
  const peakStress = stressDays.reduce((peak, day) => Math.max(peak, day.stress?.max ?? -Infinity), -Infinity)

  // The live rows (awake / since / recommended times) only make sense for the current period.
  const isCurrentPeriod =
    range === 'day'
      ? requestedDate === todayLocal()
      : range === 'week'
        ? requestedDate >= startOfWeek(todayLocal())
        : requestedDate >= startOfMonth(todayLocal())

  async function refreshGarminDays() {
    try {
      const value = await loadCache(cacheKeys.garminDays, async () => (await getGarminDays()) ?? [], {force: true})
      if (value) {
        publishGarminDays(value, true)
        setDays(value)
        setError(null)
      }
    } catch (reason) {
      if (!hasCache(cacheKeys.garminDays)) setDays([])
      setError(reason instanceof ApiError ? reason.message : 'Could not load Garmin days')
    }
  }

  function selectStored(next: Range, nextDate: string) {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('range', next)
    nextParams.set('date', nextDate)
    setSearchParams(nextParams, { replace: true })
  }

  return (
    <main className="page wide" data-range={range}>
      <header className="topbar">
        <div>
          <h1>Home</h1>
          <GarminNav />
        </div>
        <button type="button" className="ghost" onClick={logout}>
          Log out
        </button>
      </header>

      <form className="toolbar" onSubmit={onSubmit}>
        <label>
          Date
          <DateStepper value={date} onChange={requestDate} step={stepDate}
            climateSource={citedSource === 'unavailable' ? undefined : climateSource} />
        </label>
        <div className="toolbar-actions">
          <TodayButton date={requestedDate} onToday={requestDate} />
          <UpdateNowButton onClick={updateNow} pending={activityLoading} cooldownMs={cooldownMs} />
          <SyncPopout
            initialDate={requestedDate}
            onSynced={() => {void refreshGarminDays()}}
            demo={demo}
            syncDisabledReason={syncDisabledReason}
          />
        </div>
        <RangeToggle value={range} onChange={setRange} />
      </form>

      <ErrorNote message={error} />

      <StoredWeeks
        days={days}
        emptyMessage={activityLoading ? 'Loading Garmin weeks…' : error ? 'Garmin weeks are unavailable.' : demo
          ? 'No Garmin demo data available.' : syncDisabledReason ? 'No Garmin data yet.'
          : 'No Garmin data yet. Open Sync → Backfill to import history.'}
        selectedDate={requestedDate}
        onSelectDate={(iso) => selectStored('day', iso)}
        onSelectWeek={(weekStart) => selectStored('week', weekStart)}
      />

      {isCurrentPeriod ? (
        <section className="card metrics">
          <p>
            <span>Awake</span>
            <strong className="live-awake">
              {sleeping ? 'Asleep' : awakeSeconds != null ? formatSeconds(awakeSeconds) : '—'}
              {!sleeping && awakeSeconds != null && awakeInaccurate ? (
                <svg className="awake-flag" width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M6 1L11.4 10.5H0.6L6 1z" fill="currentColor" />
                  <path d="M6 4.2v2.8" stroke="var(--card)" strokeWidth="1.1" strokeLinecap="round" />
                  <circle cx="6" cy="8.6" r="0.6" fill="var(--card)" />
                </svg>
              ) : null}
            </strong>
          </p>
          {awakeInaccurate && awakeSeconds != null ? (
            <p className="awake-notice">Awake for over {formatSeconds(AWAKE_INACCURATE_SECONDS)}, Sleep data may be inaccurate or not synced yet.</p>
          ) : null}
          {wake && !sleeping ? (
            <p>
              <span>Since</span>
              <strong>{formatLocalTimestamp(wake, '-', 'dmy')}</strong>
            </p>
          ) : null}
          {recommended && !sleeping ? (
            <>
              <p>
                <span>Recommended bed</span>
                <strong>
                  {recommended.bed.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}
                  {now.getTime() > recommended.bed.getTime() ? ' (overdue)' : ''}
                </strong>
              </p>
              <p>
                <span>Recommended wake</span>
                <strong>{recommended.nextWake.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}</strong>
              </p>
            </>
          ) : null}
        </section>
      ) : null}

      <MonthChartDates value={range === 'month' ? dates : undefined}>
      <HomeSection id="heartrate" title="Heart rate" date={requestedDate} range={range}
        gaps={partialDayGap('Heart rate', dates, (date) => heartTrendDateSet.has(date)) ??
          (heartMissingDayCount === 0 ? formatCoverageGap('Heart rate samples', heartCoverage) : undefined)}
        summary={heartRateTrendDays.length ? [
          day?.heartRate?.restingRate != null ? `${day.heartRate.restingRate} bpm resting` : null,
          Number.isFinite(heartStats.min) ? `Min ${heartStats.min} bpm` : null,
          Number.isFinite(heartStats.max) ? `Max ${heartStats.max} bpm` : null,
          `Samples ${heartStats.samples}`,
        ].filter(Boolean).join(' · ') : undefined}
        status={heartSamples.length || heartRateTrendDays.length ? undefined : emptyStatus}>
        {range === 'month' || !heartSamples.length ? <HeartRateTrendChart days={heartRateTrendDays} title={null} /> : (
          <HeartRateChart samples={heartSamples} sleepWindows={heartSleepWindows} multiDay={range === 'week'}
            title={null} onSelect={(iso) => navigate(`/heartrate?date=${iso}`)} />
        )}
      </HomeSection>
      <HomeSection id="sleep" title="Sleep & HRV" date={requestedDate} range={range}
        gaps={sleepGaps}
        status={hasSleep || hrvSampleDays.length || hrvAverageDays.length ? undefined : emptyStatus} summary={[
        hasSleep ? `Sleep ${formatSeconds(stats.totalSeconds)}` : null,
        hasSleep ? `Target ${formatSeconds(stats.targetSeconds)}` : null,
        hasSleep ? `Shortfall ${formatSeconds(stats.shortfallSeconds)}` : null,
        dayHrv?.avgOvernightHrv != null ? `HRV ${dayHrv.avgOvernightHrv.toFixed(1)} ms` : null,
      ].filter(Boolean).join(' · ')}>
        {daySleep ? <SleepStagesChart sleep={daySleep} /> : range !== 'day' && hasSleep ? (
          <SleepWeekChart title="Sleep stages" nights={overviewNights}
            onSelect={(iso) => navigate(`/sleep?date=${iso}`)} monthView={range === 'month'} />
        ) : null}
        {hrvSampleDays.length ? <HrvChart days={hrvSampleDays} multiDay={range !== 'day'} title="Overnight HRV" /> :
          hrvAverageDays.length ? <HrvTrendChart days={hrvAverageDays} title="Overnight HRV" /> : null}
      </HomeSection>
      <HomeClimate date={requestedDate} range={range} dates={dates} now={Math.floor(now.getTime() / liveMinuteMs) * liveMinuteMs} />
      <HomeSection id="stress" title="Stress" date={requestedDate} range={range}
        gaps={partialDayGap('Stress', dates, (date) => stressDates.has(date))}
        summary={Number.isFinite(peakStress) ? `Peak ${peakStress}` : undefined}
        status={stressDays.length ? undefined : emptyStatus}>
        {range === 'day' ? (
          <p>Average: {day?.stress?.average ?? '—'} · Peak: {day?.stress?.max ?? '—'}</p>
        ) : <StressTrendChart days={stressDays} title={null} />}
      </HomeSection>
      </MonthChartDates>
    </main>
  )
}
