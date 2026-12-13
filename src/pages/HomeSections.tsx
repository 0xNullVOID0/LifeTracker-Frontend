import {type ReactNode, useState} from 'react'
import {Link, useNavigate, useSearchParams} from 'react-router-dom'
import {getAzureToken} from '../api/azure.ts'
import {fetchBuienradarRange} from '../api/buienradar.ts'
import {getRoomClimateByDay, getRoomClimateRange} from '../api/climate.ts'
import {ApiError} from '../api/client.ts'
import {AzureLoginForm} from '../AzureLoginForm.tsx'
import {IndoorOutdoorCharts} from '../charts/indoorOutdoor.tsx'
import {RoomClimateCharts} from '../charts/roomClimate.tsx'
import {BuienradarCharts} from '../charts/weather.tsx'
import {type DataSource, useDataSource} from '../dataSource.ts'
import {appDayStart} from '../dates.ts'
import {loadCache} from '../dataCache.ts'
import type {Range} from '../range.ts'
import type {BuienradarMeasurement} from '../types/buienradar.ts'
import type {RoomClimateMeasurement} from '../types/climate.ts'
import {liveMinuteMs, useLiveRefresh} from '../useLiveRefresh.ts'

type SectionId = 'heartrate' | 'sleep' | 'climate' | 'weather' | 'inside-outside' | 'stress'
const sections: SectionId[] = ['heartrate', 'sleep', 'climate', 'weather', 'inside-outside', 'stress']
const comparisonTitle = 'Inside & Outside climate comparisons'

type Selection = {date: string; range: Range}

export function HomeSection({id, title, summary, status, children, date, range}: Selection & {
  id: SectionId; title: string; summary?: string; status?: string; children?: ReactNode
}) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const openParam = params.get('open')
  const expanded = new Set(openParam == null ? ['heartrate', 'sleep', 'climate', 'weather'] : openParam.split(','))
  const open = expanded.has(id)
  const detailRange = id === 'stress' || (id === 'climate' || id === 'weather' || id === 'inside-outside') && range === 'month' ? 'day' : range
  const detailParams = new URLSearchParams({date, range: detailRange})
  const detailPath = `/${id}?${detailParams}`
  const detailLink = <Link className="home-section-link" to={detailPath}
    aria-label={`View ${title} details`} onClick={(event) => event.stopPropagation()}>Details</Link>
  const label = <><strong>{title}</strong>{summary ? <span className="muted">{summary}</span> : null}</>

  if (status) {
    return <section className="card home-day-section">
      <header className="home-section-status">{label}<span className="muted">{status}</span>{detailLink}</header>
    </section>
  }

  return (
    <details className="card home-day-section" open={open}>
      <summary onClick={(event) => {
        event.preventDefault()
        const next = new URLSearchParams(params)
        next.set('open', sections.filter((section) => section === id ? !open : expanded.has(section)).join(','))
        setParams(next, {preventScrollReset: true})
      }}>
        {detailLink}{label}
      </summary>
      {open ? <div className="home-day-content" onClick={(event) => {
        if (!event.defaultPrevented && event.target instanceof Element && event.target.closest('.chart')) {
          navigate(detailPath)
        }
      }}>{children}</div> : null}
    </details>
  )
}

export function HomeClimate({firstDate, lastDate, ...selection}: Selection & {firstDate: string; lastDate: string}) {
  const [params] = useSearchParams()
  const selectedSource = useDataSource()
  const citedSource = params.get('climateSource')
  const source = citedSource === 'prod' || citedSource === 'local' ? citedSource : selectedSource
  if (citedSource === 'unavailable') {
    return <>
      <HomeSection {...selection} id="climate" title="Indoor climate" status="Production data unavailable for this answer" />
      <HomeSection {...selection} id="weather" title="Outdoor weather" status="Production data unavailable for this answer" />
      <HomeSection {...selection} id="inside-outside" title={comparisonTitle} status="Production data unavailable for this answer" />
    </>
  }
  return <HomeClimateData {...selection} key={`${source}:${firstDate}:${lastDate}`} firstDate={firstDate} lastDate={lastDate} source={source} />
}

function HomeClimateData({firstDate, lastDate, source, ...selection}: Selection & {
  firstDate: string; lastDate: string; source: DataSource
}) {
  const [azureToken, setAzureToken] = useState(getAzureToken)
  const [climate, setClimate] = useState<RoomClimateMeasurement[]>([])
  const [weather, setWeather] = useState<BuienradarMeasurement[]>([])
  const [errors, setErrors] = useState<(string | null)[]>([])
  const needsLogin = source === 'prod' && !azureToken
  const multiDay = firstDate !== lastDate
  const cacheSuffix = `${source}:${firstDate}:${lastDate}`
  const {pending} = useLiveRefresh(azureToken, async ({isCurrent}) => {
    if (needsLogin) return
    const start = appDayStart(firstDate)
    const end = appDayStart(lastDate, 1)
    const [indoor, outdoor] = await Promise.allSettled([
      loadCache(`room-climate:home:${cacheSuffix}`, async () => {
        const rows = multiDay ? await getRoomClimateRange(new Date(start).toISOString(), new Date(end - 1).toISOString(), source)
          : await getRoomClimateByDay(firstDate, source)
        return (rows ?? []).filter((row) => {
          const timestamp = Date.parse(row.timestamp)
          return timestamp >= start && timestamp < end
        })
      }, {maxAge: liveMinuteMs}),
      loadCache(`buienradar:home:${cacheSuffix}`, () => fetchBuienradarRange(start, end, source), {maxAge: liveMinuteMs}),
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
      item.reason instanceof ApiError ? item.reason.message : 'Could not load measurements'))
  }, null)

  const peakCo2 = climate.reduce((peak, row) => Math.max(peak, row.cO2), -Infinity)
  const indoorTemp = climate.reduce((sum, row) => sum + row.temperature, 0) / climate.length
  const indoorHumidity = climate.reduce((sum, row) => sum + row.humidity, 0) / climate.length
  const avgTemp = weather.reduce((sum, row) => sum + row.temperature, 0) / weather.length
  const avgHumidity = weather.reduce((sum, row) => sum + row.humidity, 0) / weather.length
  const signIn = needsLogin ? <AzureLoginForm onLoggedIn={setAzureToken} /> : null
  const emptyStatus = pending ? 'Loading…' : 'No data for this period'
  return <>
    <HomeSection {...selection} id="climate" title="Indoor climate" summary={climate.length
      ? `Avg ${indoorTemp.toFixed(1)}°C / ${indoorHumidity.toFixed(0)}% RH · Peak CO₂ ${peakCo2.toFixed(0)} ppm` : undefined}
      status={signIn || climate.length ? undefined : errors[0] ?? emptyStatus}>
      {signIn ?? <RoomClimateCharts measurements={climate} multiDay={multiDay} />}
    </HomeSection>
    <HomeSection {...selection} id="weather" title="Outdoor weather" summary={weather.length
      ? `Avg ${avgTemp.toFixed(1)}°C / ${avgHumidity.toFixed(0)}% RH` : undefined}
      status={signIn || weather.length ? undefined : errors[1] ?? emptyStatus}>
      {signIn ?? <BuienradarCharts measurements={weather} range={selection.range} />}
    </HomeSection>
    <HomeSection {...selection} id="inside-outside" title={comparisonTitle}
      status={signIn || (climate.length && weather.length) ? undefined :
        errors[0] ?? errors[1] ?? (pending || (!climate.length && !weather.length) ? emptyStatus : 'Indoor and outdoor data are both needed')}>
      {signIn ?? <IndoorOutdoorCharts indoor={climate} outdoor={weather} multiDay={multiDay} />}
    </HomeSection>
  </>
}
