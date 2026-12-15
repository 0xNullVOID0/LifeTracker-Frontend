import {NavLink, useSearchParams} from 'react-router-dom'
import {dateQuery, parseDateParam} from '../dates.ts'
import {setDateSeparator, useDateSeparator} from '../dateFormat.ts'

export function GarminNav() {
  const [params] = useSearchParams()
  const date = parseDateParam(params.get('date'))
  const q = date ? dateQuery(date) : ''
  const separator = useDateSeparator()

  return (
    <nav className="nav">
      <NavLink to={`/home${q}`}>Home</NavLink>
      <NavLink to="/assistant">Assistant</NavLink>
      <NavLink to="/receipt">Receipt</NavLink>
      <NavLink to={`/weather${q}`}>Weather</NavLink>
      <NavLink to={`/climate${q}`}>Climate</NavLink>
      <NavLink to={`/inside-outside${q}`}>Inside / out</NavLink>
      <NavLink to={`/heartrate${q}`}>Heart rate</NavLink>
      <NavLink to={`/stress${q}`}>Stress</NavLink>
      <NavLink to={`/sleep${q}`}>Sleep</NavLink>
      <label hidden>
        Date format
        <select value={separator} onChange={(event) => setDateSeparator(event.target.value === '/' ? '/' : '-')}>
          <option value="-">Dashes (-)</option>
          <option value="/">Slashes (/)</option>
        </select>
      </label>
    </nav>
  )
}
