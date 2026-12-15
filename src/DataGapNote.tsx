import type {DataCoverage} from './gaps.ts'
import {formatCoverageGap} from './gaps.ts'

export function DataGapNote({ label, coverage }: { label: string; coverage: DataCoverage | null }) {
  const note = formatCoverageGap(label, coverage)
  return note ? <p className="warning" role="status">{note}</p> : null
}
