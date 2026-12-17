import {type FormEvent, useEffect, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {askAssistant, getAssistantOldestDate} from '../api/assistant.ts'
import {ApiError, isAbortError, rateLimitMessage} from '../api/client.ts'
import {useAuth} from '../auth/AuthProvider.tsx'
import {addDays, dateQuery, formatNumericDate, todayLocal} from '../dates.ts'
import {useDateSeparator} from '../dateFormat.ts'
import {ErrorNote} from '../ErrorNote.tsx'
import type {AssistantAskResponse} from '../types/assistant.ts'
import {useEnv} from '../useEnv.ts'
import {GarminNav} from './NavBar.tsx'

const MAX_QUESTION_LENGTH = 500
const STORAGE_KEY = 'lifetracker.assistant'

type StoredAssistantState = {
  start: string
  end: string
  question: string
  result: AssistantAskResponse | null
}

function loadStoredState(): StoredAssistantState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return {start: '', end: '', question: '', result: null}
    const parsed = JSON.parse(raw) as Partial<StoredAssistantState>
    return {
      start: typeof parsed.start === 'string' ? parsed.start : '',
      end: typeof parsed.end === 'string' ? parsed.end : '',
      question: typeof parsed.question === 'string' ? parsed.question : '',
      result: parsed.result ?? null,
    }
  } catch {
    return {start: '', end: '', question: '', result: null}
  }
}

const EXAMPLE_QUESTIONS = [
  'When was indoor CO₂ highest? List the top three periods with sustained CO₂ above 1,200 ppm, including the date, time window, peak, and how long each lasted.',
  'When did the room likely get fresh air? Find the biggest rapid CO₂ drops and show how the temperature changed at the same time. Treat ventilation as a possible explanation, not a confirmed cause.',
  'How did indoor room temperature and humidity track against outdoor Buienradar weather?',
]

export function AssistantPage() {
  const separator = useDateSeparator()
  const {logout} = useAuth()
  const {demo, ready: envReady} = useEnv()

  const today = todayLocal()
  const [initial] = useState(loadStoredState)
  const [selectedStart, setStart] = useState(initial.start)
  const [selectedEnd, setEnd] = useState(initial.end)
  const [history, setHistory] = useState<{oldestDate: string | null; maxWindowDays: number} | null>()
  const [question, setQuestion] = useState(initial.question)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AssistantAskResponse | null>(initial.result)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({start: selectedStart, end: selectedEnd, question, result}))
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedStart, selectedEnd, question, result])

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  useEffect(() => {
    if (!envReady) return
    const controller = new AbortController()
    void getAssistantOldestDate(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setHistory(data) },
      () => { if (!controller.signal.aborted) setHistory(null) },
    )
    return () => controller.abort()
  }, [envReady])

  const maxWindowDays = history?.maxWindowDays ?? 180
  const start = selectedStart || history?.oldestDate || ''
  const rangeLimit = start ? addDays(start, maxWindowDays - 1) : today
  const latestEnd = rangeLimit < today ? rangeLimit : today
  const end = selectedEnd || latestEnd
  const trimmedQuestion = question.trim()
  const rangeInvalid = Boolean(start && end && end < start)
  const rangeTooLong = Boolean(start && end > rangeLimit)
  const canAsk = envReady && Boolean(start) && !rangeInvalid && !rangeTooLong

  function applyPreset(days: number) {
    const presetEnd = addDays(start, Math.min(days, maxWindowDays) - 1)
    setEnd(presetEnd < today ? presetEnd : today)
  }

  function onClear() {
    abortRef.current?.abort()
    setQuestion('')
    setResult(null)
    setError(null)
    try {
      sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      // Ignore storage errors
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!trimmedQuestion || loading || !canAsk) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setLoading(true)
    setError(null)

    try {
      const response = await askAssistant(
        {
          question: trimmedQuestion,
          start: start || undefined,
          end: end || undefined,
        },
        controller.signal,
      )
      if (response) setResult(response)
    } catch (reason) {
      if (isAbortError(reason)) return
      if (reason instanceof ApiError && reason.status === 429) {
        setError(rateLimitMessage('Assistant request limit reached', reason.retryAfter))
      } else {
        setError(reason instanceof ApiError ? reason.message : 'Request failed')
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setLoading(false)
      }
    }
  }

  return (
    <div className="page wide">
      <header className="topbar">
        <div>
          <h1>Assistant</h1>
          <GarminNav />
        </div>
        <button type="button" className="ghost" onClick={logout}>
          Log out
        </button>
      </header>

      <p className="lede">
        Ask questions across the available Garmin, indoor RoomClimate, and Buienradar weather data sets (up to 180 days per query).
      </p>

      {envReady && demo ? (
        <div className="warning" role="status">
          Demo answers are limited to the data available on this demo. You can ask up to five questions per hour.
        </div>
      ) : null}

      <form className="card assistant-form" onSubmit={onSubmit}>
        <div className="assistant-controls">
          <label>
            <span>Start</span>
            <input
              type="date"
              value={start}
              max={today}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            <span>End</span>
            <input
              type="date"
              value={end}
              max={today}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <div className="assistant-presets">
            {[7, 30, 90, 180].map((days) => (
              <button key={days} type="button" className="ghost" disabled={!start} onClick={() => applyPreset(days)}>
                {days} days
              </button>
            ))}
          </div>
        </div>

        {rangeInvalid ? (
          <p className="error">End date must not be before start date.</p>
        ) : null}
        {rangeTooLong ? <p className="error">Queries are limited to {maxWindowDays} days.</p> : null}
        {history === null && !start ? <p className="error">Could not load the oldest date. Choose a start date manually.</p> : null}
        {history && !history.oldestDate && !start ? <p className="muted">No history dates found. Choose a start date manually.</p> : null}

        <label className="assistant-question-label">
          <span>Question (CTRL + ENTER to ask)</span>
          <textarea
            rows={3}
            maxLength={MAX_QUESTION_LENGTH}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                onSubmit(e as unknown as FormEvent<HTMLFormElement>)
              }
            }}
            placeholder="Ask about sleep, HRV, stress, indoor CO2, or outdoor weather..."
            disabled={loading}
          />
        </label>

        <div className="assistant-examples">
          {EXAMPLE_QUESTIONS.map((sample) => (
            <button
              key={sample}
              type="button"
              className="ghost assistant-example-btn"
              disabled={loading}
              onClick={() => setQuestion(sample)}
            >
              {sample}
            </button>
          ))}
        </div>

        <div className="assistant-footer">
          <span className="muted">
            {trimmedQuestion.length}/{MAX_QUESTION_LENGTH}
          </span>
          <div className="assistant-presets">
            <button
              type="button"
              className="ghost"
              disabled={loading || (!question && !result && !error)}
              onClick={onClear}
            >
              Clear
            </button>
            <button
              type="submit"
              disabled={!trimmedQuestion || loading || !canAsk}
            >
              {loading ? 'Thinking…' : 'Ask'}
            </button>
          </div>
        </div>
        {loading ? (
          <div className="request-progress-track" role="progressbar" aria-label="Assistant is thinking">
            <div className="request-progress-fill" />
          </div>
        ) : null}
      </form>

      <ErrorNote message={error} />

      {result ? (
        <section className="card assistant-answer">
          <div className="assistant-meta">
            <span>
              Range: <strong>{formatNumericDate(result.rangeUsed.start, separator)}</strong> to <strong>{formatNumericDate(result.rangeUsed.end, separator)}</strong>
            </span>
            <span>
              Days with data: <strong>{result.daysIncluded}</strong>
            </span>
          </div>
          <div className="assistant-answer-text">
            {result.productionClimateUnavailable ? (
              <div className="warning" role="status">
                Production climate and weather data are unavailable. This answer uses only local Garmin data.
              </div>
            ) : null}
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {result.answer}
            </ReactMarkdown>
          </div>
          {result.citations.length > 0 ? (
            <div className="assistant-citations">
              <span className="muted">Cited days:</span>
              {result.citations.map((date) => {
                const params = new URLSearchParams(dateQuery(date))
                params.set('range', 'day')
                const sections = result.citationDetails?.find((citation) => citation.date === date)?.sections
                if (sections?.length) params.set('open', sections.join(','))
                if (result.productionClimateUnavailable) params.set('climateSource', 'unavailable')
                else if (result.climateSource) params.set('climateSource', result.climateSource)
                return <Link key={date} className="assistant-citation-link" to={`/home?${params}`}>{formatNumericDate(date, separator)}</Link>
              })}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}
