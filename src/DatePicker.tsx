import {useEffect, useId, useRef, useState} from 'react'
import {DayPicker, labelDayButton} from 'react-day-picker'
import 'react-day-picker/style.css'
import {getAzureToken} from './api/azure.ts'
import {sourceFetch, type DataSource} from './dataSource.ts'
import {formatNumericDate, fromIsoDate, toIsoDate, todayLocal} from './dates.ts'

type DatePickerProps = {
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  climateSource?: DataSource
}

type ClimateDay = {date: string; indoor: boolean; outdoor: boolean}

export function DatePicker({ value, onChange, disabled, climateSource }: DatePickerProps) {
  const selected = fromIsoDate(value)
  const today = fromIsoDate(todayLocal())
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(selected)
  const rootRef = useRef<HTMLDivElement>(null)
  const popupId = useId()
  const monthStart = `${toIsoDate(month).slice(0, 7)}-01`
  const availabilityKey = `${climateSource}:${monthStart}`
  const [availability, setAvailability] = useState<{key: string; days: ClimateDay[] | null}>()
  const days = availability?.key === availabilityKey ? availability.days : undefined
  const needsAzureLogin = climateSource === 'prod' && !getAzureToken()

  useEffect(() => {
    if (!open || !climateSource || needsAzureLogin) return
    const controller = new AbortController()
    void sourceFetch<ClimateDay[]>(climateSource, `/api/climate/available-days?month=${monthStart}`, {signal: controller.signal})
      .then((result) => {
        if (!controller.signal.aborted) setAvailability({key: availabilityKey, days: Array.isArray(result) ? result : null})
      })
      .catch(() => {
        if (!controller.signal.aborted) setAvailability({key: availabilityKey, days: null})
      })
    return () => controller.abort()
  }, [open, climateSource, monthStart, availabilityKey, needsAzureLogin])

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

  const label = formatNumericDate(value, '-', 'dmy')

  return (
    <div className="datepicker" ref={rootRef}>
      <button
        type="button"
        className="datepicker-trigger"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popupId}
        onClick={() => {
          if (!open) setMonth(fromIsoDate(value))
          setOpen((current) => !current)
        }}
      >
        {label}
      </button>
      {open ? (
        <div className="datepicker-popover" id={popupId} role="dialog" aria-label="Choose date">
          <DayPicker
            mode="single"
            required
            animate
            navLayout="around"
            selected={selected}
            month={month}
            onMonthChange={setMonth}
            onSelect={(next) => {
              if (!next) return
              onChange(toIsoDate(next))
              setOpen(false)
            }}
            captionLayout="dropdown"
            startMonth={new Date(2020, 0)}
            endMonth={today}
            disabled={{ after: today }}
            today={today}
            weekStartsOn={1}
            modifiers={{
              indoor: days?.filter((day) => day.indoor).map((day) => fromIsoDate(day.date)) ?? [],
              outdoor: days?.filter((day) => day.outdoor).map((day) => fromIsoDate(day.date)) ?? [],
            }}
            modifiersClassNames={{indoor: 'calendar-indoor', outdoor: 'calendar-outdoor'}}
            labels={{labelDayButton: (day, modifiers, options) => [
              labelDayButton(day, modifiers, options),
              modifiers.indoor && 'Indoor climate available',
              modifiers.outdoor && 'Outdoor weather available',
            ].filter(Boolean).join(', ')}}
          />
          {climateSource && (
            <div className="calendar-climate-legend">
              {needsAzureLogin ? 'Sign in to Azure to see climate availability.' : days === null ? 'Climate availability unavailable.' : <>
                <span className="calendar-indoor">Indoor climate</span>
                <span className="calendar-outdoor">Outdoor weather</span>
              </>}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
