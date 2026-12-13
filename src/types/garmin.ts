export type GarminDay = {
  date: string
  heartRate: DailyHeartRate | null
  stress: DailyStress | null
  sleep: DailySleep | null
  hrv: DailyHRV | null
  createdAt: string
  updatedAt: string
}

export type DailyStress = {
  date: string
  average: number
  max: number
  createdAt: string
  updatedAt: string
}

export type DailyHeartRate = {
  date: string
  restingRate: number
  min: number
  max: number
  samples: HeartRateSample[]
  createdAt: string
  updatedAt: string
}

export type HeartRateSample = {
  date: string
  timestamp: string
  bpm: number
  sleeping: boolean
  createdAt: string
  updatedAt: string
}

export type DailySleep = {
  date: string
  startGMT: string
  endGMT: string
  startLocal: string
  endLocal: string
  sleepTimeSeconds: number
  deepSleepSeconds: number
  lightSleepSeconds: number
  remSleepSeconds: number
  awakeSleepSeconds: number
  avgHeartRate: number
  avgSleepStress: number
  createdAt: string
  updatedAt: string
}

export type AwakeWindow = {
  id: number
  priorSleepID: string
  priorSleep: DailySleep
  subsequentSleepID: string
  subsequentSleep: DailySleep
  startLocal: string
  endLocal: string
  duration: string
}

export type HrvStatus = 'Balanced' | 'Unbalanced' | 'Low' | 'Poor' | 'Unknown'

export type HrvSample = {
  date: string
  timestamp: string
  value: number
  createdAt: string
  updatedAt: string
}

export type DailyHRV = {
  date: string
  avgOvernightHrv: number | null
  status: HrvStatus | null
  samples: HrvSample[]
  createdAt: string
  updatedAt: string
}
