import {Link} from 'react-router-dom'
import {addDays, dateQuery, formatDayLabel, formatMonthDay, fromIsoDate, isoWeek, startOfWeek} from '../dates.ts'
import type {GarminDay} from '../types/garmin.ts'

type StoredWeeksProps = {
  days: GarminDay[]
  emptyMessage: string
  selectedDate: string
  onSelectDate: (date: string) => void
  onSelectWeek: (weekStart: string) => void
}

type StoredWeek = {
  key: string
  label: string
  rangeLabel: string
  days: GarminDay[]
}

// Show months properly without repeating if same month like "Sep 7–13" "Aug 31–Sep 6"
function formatWeekRange(startIso: string, endIso: string): string {
  if (startIso.slice(0, 7) === endIso.slice(0, 7)) {
    return `${formatMonthDay(startIso)}–${fromIsoDate(endIso).getDate()}`
  }
  return `${formatMonthDay(startIso)}–${formatMonthDay(endIso)}`
}

function groupWeeks(days: GarminDay[]): StoredWeek[] {
  const byWeek = new Map<string, GarminDay[]>()
  for (const day of days) {
    const key = startOfWeek(day.date)
    const list = byWeek.get(key)
    if (list) list.push(day)
    else byWeek.set(key, [day])
  }
  const weeks = Array.from(byWeek, ([key, list]): StoredWeek => ({
    key,
    label: `Week ${isoWeek(key)}`,
    rangeLabel: formatWeekRange(key, addDays(key, 6)),
    days: list.sort((a, b) => (a.date > b.date ? 1 : -1)),
  }))
  return weeks.sort((a, b) => (a.key < b.key ? 1 : -1))
}

export function StoredWeeks({days, emptyMessage, selectedDate, onSelectDate, onSelectWeek}: StoredWeeksProps) {
  const weeks = groupWeeks(days)
  const selectedWeek = startOfWeek(selectedDate)

  return (
    <details className="card home-day-section stored-weeks-panel" open>
      <summary>
        <strong>Available Garmin weeks</strong>
        <span className="muted">{weeks.length} {weeks.length === 1 ? 'week' : 'weeks'}</span>
      </summary>
      {weeks.length === 0 ? <p className="muted">{emptyMessage}</p> : null}
      <div className="stored-weeks">
        {weeks.map((week) => (
          <div key={week.key} className={week.key === selectedWeek ? 'stored-week active' : 'stored-week'}>
            <button type="button" className="link" onClick={() => onSelectWeek(week.key)}>
              {week.label} · {week.rangeLabel} · {week.days.length} of 7 days
            </button>
            <div className="stored-days">
              {week.days.map((day) => (
                <div
                  key={day.date}
                  className={day.date === selectedDate ? 'stored-day active' : 'stored-day'}
                >
                  <button type="button" className="stored-day-date" onClick={() => onSelectDate(day.date)}>
                    {formatDayLabel(day.date)}
                  </button>
                  {day.heartRate ? (
                    <Link className="stored-day-flag" title="Heart rate" to={`/heartrate${dateQuery(day.date)}`}>
                      HR
                    </Link>
                  ) : null}
                  {day.stress ? (
                    <Link className="stored-day-flag" title="Stress" to={`/stress${dateQuery(day.date)}`}>
                      STR
                    </Link>
                  ) : null}
                  {day.sleep ? (
                    <Link className="stored-day-flag" title="Sleep" to={`/sleep${dateQuery(day.date)}`}>
                      SLP
                    </Link>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </details>
  )
}
