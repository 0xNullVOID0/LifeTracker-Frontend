import type {Range} from './range.ts'

const allRanges: Range[] = ['day', 'week', 'month']

const labels: Record<Range, string> = {
  day: 'Day',
  week: 'Week',
  month: 'Month',
}

export function RangeToggle({
  value,
  onChange,
  ranges = allRanges,
}: {
  value: Range
  onChange: (next: Range) => void
  ranges?: Range[]
}) {
  return (
    <div className="range-toggle">
      {ranges.map((range) => (
        <button
          key={range}
          type="button"
          className={value === range ? 'active' : ''}
          aria-pressed={value === range}
          onClick={() => onChange(range)}
        >
          {labels[range]}
        </button>
      ))}
    </div>
  )
}
