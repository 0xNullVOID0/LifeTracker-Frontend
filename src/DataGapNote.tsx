import type {DataCoverage} from './gaps.ts'
import {coveragePercent, formatGapStamp} from './gaps.ts'

export function DataGapNote({ label, coverage }: { label: string; coverage: DataCoverage | null }) {
  if (!coverage || coverage.count === 0 || !coverage.largest) return null

  // Don't show note if there's no data at all, the existing no rows already covers it
  if (coverage.fraction === 0) return null
  
  const hours = (coverage.missingMs / 3_600_000).toFixed(1)
  const largest = coverage.largest
  return (
    <p className="warning" role="status">
      {label} missing for {hours} h ({100 - coveragePercent(coverage)}% of the period). {coverage.count} gap
      {coverage.count === 1 ? '' : 's'}, longest {formatGapStamp(largest.start)} → {formatGapStamp(largest.end)}.
    </p>
  )
}
