import {useEffect, useRef, useState} from 'react'
import {DayPicker, type DateRange} from 'react-day-picker'
import {ApiError, isAbortError} from './api/client.ts'
import {syncGarminRange, type BackfillResult} from './api/garmin.ts'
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
  const abortRef = useRef<AbortController | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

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
  const valid = spanDays != null && spanDays <= 31

  async function runSync() {
    if (syncBlocked || !range.from || !range.to || !valid || pending) return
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
        disabled={demo}
        title={demo ? 'Syncing is disabled in demo mode' : undefined}
        onClick={() => {
          if (!open) setMonth(fromIsoDate(initialDate))
          setOpen((current) => !current)
        }}
      >
        Sync
      </button>
      {open ? (
        <div className="sync-popover" role="dialog" aria-label="Sync Garmin data">
          <div className="sync-presets">
            <button type="button" className="ghost" onClick={() => setRange(presetRange(7))}>
              Last 7 days
            </button>
            <button type="button" className="ghost" onClick={() => setRange(presetRange(31))}>
              Last 31 days
            </button>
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
          {spanDays != null && spanDays > 31 ? (
            <p className="awake-notice">Ranges are limited to 31 days.</p>
          ) : null}
          <span className="sync-run-wrap" title={syncDisabledReason ?? (demo ? 'Syncing is disabled in demo mode' : undefined)}>
            <button
              type="button"
              className="sync-run"
              onClick={() => void runSync()}
              disabled={syncBlocked || !valid || pending}
            >
              {pending ? 'Syncing…' : 'Sync range'}
            </button>
          </span>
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
