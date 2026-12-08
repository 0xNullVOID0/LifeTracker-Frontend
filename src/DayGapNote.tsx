import {formatDayLabel} from './dates.ts'
import {missingDates} from './gaps.ts'

function shortDay(iso: string): string {
  return formatDayLabel(iso)
}

// Missing day notice for per-day summary charts (Garmin sleep, heart rate, stress)
// Same card styling as DataGapNote, but counts calendar days that have no record instead of gaps in a timestamp series
export function DayGapNote({
  label,
  dates,
  has,
}: {
  label: string
  dates: string[]
  has: (date: string) => boolean
}) {
  const { missing, considered } = missingDates(dates, has)
  if (missing.length === 0) return null

  // Only show note on partial gaps, the existing "No data for this period" covers empty periods
  if (considered > 0 && missing.length === considered) return null
  
  const preview = missing.slice(0, 5).map(shortDay).join(', ')
  const more = missing.length > 5 ? ` +${missing.length - 5} more` : ''
  return (
    <p className="warning" role="status">
      {label} data missing for {missing.length} of {considered} days — {preview}
      {more}.
    </p>
  )
}
