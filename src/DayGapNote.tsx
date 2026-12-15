import {partialDayGap} from './gaps.ts'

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
  const note = partialDayGap(label, dates, has)
  return note ? <p className="warning" role="status">{note}</p> : null
}
