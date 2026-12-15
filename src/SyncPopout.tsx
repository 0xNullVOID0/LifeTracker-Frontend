import {useEffect, useEffectEvent, useRef, useState} from 'react'
import {DayPicker, type DateRange} from 'react-day-picker'
import {ApiError, isAbortError} from './api/client.ts'
import {getGarminBackfill, startGarminBackfill, syncGarminRange, type BackfillResult, type GarminBackfillJob} from './api/garmin.ts'
import {fromIsoDate, toIsoDate, todayLocal} from './dates.ts'

type SyncPopoutProps = {
  initialDate: string
  onSynced: () => void
  demo?: boolean
  syncDisabledReason?: string | null
}

function presetRange(days: number): DateRange {
  const to = fromIsoDate(todayLocal())
  return {
    from: new Date(to.getFullYear(), to.getMonth(), to.getDate() - (days - 1)),
    to,
  }
}

export function SyncPopout({initialDate, onSynced, demo = false, syncDisabledReason = null}: SyncPopoutProps) {
  const syncBlocked = demo || Boolean(syncDisabledReason)
  const [open, setOpen] = useState(false)
  const [range, setRange] = useState<DateRange>(() => presetRange(14))
  const [month, setMonth] = useState<Date>(() => fromIsoDate(initialDate))
  const [pending, setPending] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState<BackfillResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cancelled, setCancelled] = useState(false)
  const [backfillMode, setBackfillMode] = useState(false)
  const [startingBackfill, setStartingBackfill] = useState(false)
  const [backfill, setBackfill] = useState<GarminBackfillJob | null>(null)
  const [pollError, setPollError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const activeBackfillId = backfill && backfill.status !== 'completed' && backfill.status !== 'failed' ? backfill.id : null
  const backfillFinished = useEffectEvent(() => onSynced())

  useEffect(() => {
    if (demo || !activeBackfillId) return
    const id = activeBackfillId
    const controller = new AbortController()
    let timer: number | undefined

    async function poll() {
      try {
        const job = await getGarminBackfill(id, controller.signal)
        if (controller.signal.aborted) return
        if (job?.id !== id) throw new Error('Invalid backfill status response')
        setBackfill(job)
        setPollError(null)
        if (job.status === 'completed' || job.status === 'failed') {
          backfillFinished()
          return
        }
      } catch (reason) {
        if (controller.signal.aborted) return
        if (reason instanceof ApiError && reason.status === 404) {
          setBackfill(null)
          setPollError('Backfill status is no longer available.')
          return
        }
        setPollError('Unable to check backfill status. Retrying…')
      }
      timer = window.setTimeout(() => void poll(), 3000)
    }

    void poll()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [activeBackfillId, demo])

  useEffect(() => {
    if (!pending) return
    const start = Date.now()
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => window.clearInterval(id)
  }, [pending])

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  const today = fromIsoDate(todayLocal())
  const spanDays =
    range.from && range.to ? Math.round((range.to.getTime() - range.from.getTime()) / 86_400_000) + 1 : null
  const maxDays = backfillMode ? 3660 : 31
  const valid = spanDays != null && spanDays >= 1 && spanDays <= maxDays && range.to != null && range.to <= today
  const busy = pending || startingBackfill || Boolean(activeBackfillId)

  async function runBackfill() {
    if (syncBlocked || busy || !valid || spanDays == null || !range.to) return
    setStartingBackfill(true)
    setError(null)
    setPollError(null)
    try {
      const job = await startGarminBackfill(spanDays, toIsoDate(range.to))
      if (typeof job?.id !== 'string') throw new Error('Invalid backfill response')
      setBackfill(job)
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Could not start backfill')
    } finally {
      setStartingBackfill(false)
    }
  }

  async function runSync() {
    if (syncBlocked || !range.from || !range.to || !valid || busy) return
    const controller = new AbortController()
    abortRef.current = controller
    setPending(true)
    setElapsed(0)
    setError(null)
    setResult(null)
    setCancelled(false)
    try {
      const value = await syncGarminRange(toIsoDate(range.from), toIsoDate(range.to), controller.signal)
      setResult(value)
      onSynced()
    } catch (reason) {
      if (isAbortError(reason)) {
        // Server stops at the next day boundary once the request is dropped
        // Days already written stay in the DB, so refresh the view to show them
        setCancelled(true)
        onSynced()
      } else {
        setError(reason instanceof ApiError ? reason.message : 'Sync failed')
      }
    } finally {
      abortRef.current = null
      setPending(false)
    }
  }

  function cancelSync() {
    abortRef.current?.abort()
  }

  return (
    <div className="sync-popout datepicker" ref={rootRef}>
      <button
        type="button"
        className="ghost"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!open) setMonth(fromIsoDate(initialDate))
          setOpen((current) => !current)
        }}
      >
        Sync
      </button>
      {open ? (
        <div className="sync-popover" role="dialog" aria-label="Sync Garmin data">
          <div className="range-toggle" role="group" aria-label="Sync mode">
            {[{label: 'Regular sync', backfill: false}, {label: 'Backfill', backfill: true}].map(({label, backfill}) => (
              <button key={label} type="button" className={backfillMode === backfill ? 'active' : undefined}
                aria-pressed={backfillMode === backfill} disabled={pending || startingBackfill} onClick={() => {
                  setBackfillMode(backfill)
                  setError(null)
                }}>
                {label}
              </button>
            ))}
          </div>
          <div className="sync-presets">
            <button type="button" className="ghost" onClick={() => setRange(presetRange(7))}>
              Last 7 days
            </button>
            <button type="button" className="ghost" onClick={() => setRange(presetRange(31))}>
              Last 31 days
            </button>
            {backfillMode ? (
              <button type="button" className="ghost" onClick={() => setRange(presetRange(365))}>
                Last 365 days
              </button>
            ) : null}
          </div>
          <DayPicker
            mode="range"
            required
            animate
            navLayout="around"
            selected={range}
            onSelect={setRange}
            month={month}
            onMonthChange={setMonth}
            captionLayout="dropdown"
            startMonth={new Date(2020, 0)}
            endMonth={today}
            disabled={{after: today}}
            today={today}
            weekStartsOn={1}
          />
          {spanDays != null && spanDays > maxDays ? (
            <p className="awake-notice">Ranges are limited to {maxDays} days.</p>
          ) : null}
          <span className="sync-run-wrap" title={syncDisabledReason ?? (demo ? 'Syncing is disabled in demo mode' : undefined)}>
            <button
              type="button"
              className="sync-run"
              onClick={() => void (backfillMode ? runBackfill() : runSync())}
              disabled={syncBlocked || !valid || busy}
            >
              {backfillMode ? (startingBackfill ? 'Queueing…' : 'Start backfill') : (pending ? 'Syncing…' : 'Sync range')}
            </button>
          </span>
          {backfill ? (
            <div role="status" className="sync-result">
              Backfill {backfill.status === 'cooldown' ? 'paused between batches' : backfill.status} · {backfill.synced} synced · {backfill.empty} empty
              {backfill.nextDate ? ` · ${backfill.status === 'failed' ? 'Stopped at' : backfill.status === 'running' ? 'Batch starting' : 'Next batch starts'} ${backfill.nextDate}` : ''}
            </div>
          ) : null}
          {backfill?.error ? <p className="error">{backfill.error}</p> : null}
          {pollError ? <p className="error">{pollError}</p> : null}
          {pending ? (
            <div className="sync-progress">
              <div className="sync-progress-track">
                <div className="sync-progress-fill" />
              </div>
              <div className="sync-progress-label">
                <span>Syncing {spanDays} days…</span>
                <span className="sync-progress-elapsed">{elapsed}s</span>
              </div>
              <button type="button" className="ghost" onClick={cancelSync}>
                Cancel
              </button>
            </div>
          ) : null}
          {cancelled ? <p className="sync-result">Sync cancelled.</p> : null}
          {result ? (
            <p className="sync-result">
              {result.synced} {result.synced === 1 ? 'day' : 'days'} synced · {result.empty} empty
            </p>
          ) : null}
          {result?.error ? <p className="error">Sync stopped at {result.stoppedAt}: {result.error}</p> : null}
          {error ? <p className="error">{error}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
