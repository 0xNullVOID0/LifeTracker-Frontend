export type AssistantAskRequest = {
  question: string
  start?: string
  end?: string
}

export type AssistantDateRange = {
  start: string
  end: string
}

export type AssistantAskResponse = {
  answer: string
  citations: string[]
  citationDetails?: {date: string; sections: string[]}[]
  climateSource?: 'local' | 'prod' | null
  rangeUsed: AssistantDateRange
  daysIncluded: number
  productionClimateUnavailable?: boolean
}
