import {type FormEvent, useState} from 'react'
import {azureLogin, getAzureToken} from './api/azure.ts'
import {ApiError} from './api/client.ts'

// Shared Azure sign in for production sensor reads, the local source uses the normal app token and never renders this
export function AzureLoginForm({onLoggedIn}: {onLoggedIn: (token: string) => void}) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setPending(true)
    try {
      await azureLogin(password)
      setPassword('')
      onLoggedIn(getAzureToken() ?? '')
    } catch (caught) {
      setError(caught instanceof ApiError && caught.status === 401 ? 'Wrong Azure password' : 'Azure login failed')
    } finally {
      setPending(false)
    }
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <label>
        Azure password
        <input
          type="password"
          name="azure-password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>
      {error ? <p className="error">{error}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in to Azure'}
      </button>
    </form>
  )
}
