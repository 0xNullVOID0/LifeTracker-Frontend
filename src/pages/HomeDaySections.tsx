import {type ReactNode, useState} from 'react'
import {useSearchParams} from 'react-router-dom'
import {getAzureToken} from '../api/azure.ts'
import {fetchBuienradarDay} from '../api/buienradar.ts'
import {getRoomClimateByDay} from '../api/climate.ts'
import {ApiError} from '../api/client.ts'
import {AzureLoginForm} from '../AzureLoginForm.tsx'
import {RoomClimateCharts} from '../charts/roomClimate.tsx'
import {BuienradarCharts} from '../charts/weather.tsx'
import {type DataSource, useDataSource} from '../dataSource.ts'
import {appDayStart} from '../dates.ts'
import {loadCache} from '../dataCache.ts'
import {ErrorNote} from '../ErrorNote.tsx'
import type {BuienradarMeasurement} from '../types/buienradar.ts'
import type {RoomClimateMeasurement} from '../types/climate.ts'
import {liveMinuteMs, useLiveRefresh} from '../useLiveRefresh.ts'

type DaySection = 'heartrate' | 'sleep' | 'stress' | 'climate' | 'weather'
const sections: DaySection[] = ['heartrate', 'sleep', 'stress', 'climate', 'weather']

export function HomeDaySection({id, title, summary, children}: {
  id: DaySection; title: string; summary?: string; children: ReactNode
}) {
  const [params, setParams] = useSearchParams()
  const openParam = params.get('open')
  const expanded = new Set(openParam == null ? ['heartrate', 'sleep'] : openParam.split(','))
  const open = expanded.has(id)

  return (
    <details className="card home-day-section" open={open}>
      <summary onClick={(event) => {
        event.preventDefault()
        const next = new URLSearchParams(params)
        next.set('open', sections.filter((section) => section === id ? !open : expanded.has(section)).join(','))
        setParams(next, {preventScrollReset: true})
      }}>
        <strong>{title}</strong>{summary ? <span className="muted">{summary}</span> : null}
      </summary>
      {open ? <div className="home-day-content">{children}</div> : null}
    </details>
  )
}

export function HomeDayClimate({date}: {date: string}) {
  const [params] = useSearchParams()
  const selectedSource = useDataSource()
  const citedSource = params.get('climateSource')
  const source = citedSource === 'prod' || citedSource === 'local' ? citedSource : selectedSource
  if (citedSource === 'unavailable') {
    return <>
      <HomeDaySection id="climate" title="Indoor climate" summary="Production unavailable">
        <p className="empty">Production climate data was unavailable for this answer.</p>
      </HomeDaySection>
      <HomeDaySection id="weather" title="Outdoor weather" summary="Production unavailable">
        <p className="empty">Production weather data was unavailable for this answer.</p>
      </HomeDaySection>
    </>
  }
  return <HomeDayClimateData key={`${source}:${date}`} date={date} source={source} />
}

function HomeDayClimateData({date, source}: {date: string; source: DataSource}) {
  const [azureToken, setAzureToken] = useState(getAzureToken)
  const [climate, setClimate] = useState<RoomClimateMeasurement[]>([])
  const [weather, setWeather] = useState<BuienradarMeasurement[]>([])
  const [errors, setErrors] = useState<(string | null)[]>([])
  const needsLogin = source === 'prod' && !azureToken
  const {pending} = useLiveRefresh(azureToken, async ({isCurrent}) => {
    if (needsLogin) return
    const [indoor, outdoor] = await Promise.allSettled([
      loadCache(`room-climate:home:${source}:${date}`, async () => (await getRoomClimateByDay(date, source)) ?? [], {maxAge: liveMinuteMs}),
      loadCache(`buienradar:home:${source}:${date}`, () => fetchBuienradarDay(appDayStart(date), appDayStart(date, 1), source), {maxAge: liveMinuteMs}),
    ])
    if (!isCurrent()) return
    if (source === 'prod' && [indoor, outdoor].some((item) => item.status === 'rejected' &&
      item.reason instanceof ApiError && item.reason.status === 401)) {
      setAzureToken(null)
      return
    }
    setClimate(indoor.status === 'fulfilled' ? indoor.value : [])
    setWeather(outdoor.status === 'fulfilled' ? outdoor.value : [])
    setErrors([indoor, outdoor].map((item) => item.status === 'fulfilled' ? null :
      item.reason instanceof ApiError ? item.reason.message : 'Could not load day measurements'))
  }, null)

  const label = source === 'prod' ? 'Production' : 'Local'
  const peakCo2 = climate.reduce((peak, row) => Math.max(peak, row.cO2), -Infinity)
  const indoorTemp = climate.reduce((sum, row) => sum + row.temperature, 0) / climate.length
  const indoorHumidity = climate.reduce((sum, row) => sum + row.humidity, 0) / climate.length
  const avgTemp = weather.reduce((sum, row) => sum + row.temperature, 0) / weather.length
  const avgHumidity = weather.reduce((sum, row) => sum + row.humidity, 0) / weather.length
  const maxRain = weather.reduce((peak, row) => Math.max(peak, row.rainFallLast24Hour ?? -Infinity), -Infinity)
  const signIn = needsLogin ? <AzureLoginForm onLoggedIn={setAzureToken} /> : null
  return <>
    <HomeDaySection id="climate" title="Indoor climate" summary={climate.length
      ? `${label} · Avg ${indoorTemp.toFixed(1)}°C / ${indoorHumidity.toFixed(0)}% RH · Peak CO₂ ${peakCo2.toFixed(0)} ppm` : label}>
      {signIn ?? (errors[0] ? <ErrorNote message={errors[0]} /> : pending ? <p>Loading climate…</p> :
        climate.length ? <RoomClimateCharts measurements={climate} /> : <p className="empty">No indoor climate data for this day.</p>)}
    </HomeDaySection>
    <HomeDaySection id="weather" title="Outdoor weather" summary={weather.length
      ? `${label} · Avg ${avgTemp.toFixed(1)}°C / ${avgHumidity.toFixed(0)}% RH` : label}>
      {signIn ?? (errors[1] ? <ErrorNote message={errors[1]} /> : pending ? <p>Loading weather…</p> : weather.length ? <>
        {Number.isFinite(maxRain) ? <p>Peak 24-hour rainfall reading: {maxRain.toFixed(1)} mm</p> : null}
        <BuienradarCharts measurements={weather} />
      </> : <p className="empty">No outdoor weather data for this day.</p>)}
    </HomeDaySection>
  </>
}
