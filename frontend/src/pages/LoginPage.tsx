import { useState, type FormEvent } from 'react'
import { ApiError } from '../lib/api'

type LoginPageProps = {
  onLogin: (username: string, password: string) => Promise<void>
  theme: 'light' | 'dark'
}

export function LoginPage({ onLogin, theme }: LoginPageProps) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setPending(true)
    try {
      await onLogin(username, password)
    } catch (error) {
      if (error instanceof ApiError) {
        setError(error.status === 401 ? 'Invalid username or password.' : error.message)
      } else {
        setError('Could not reach the sign-in service. Check that the API and database are running, then try again.')
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="login-screen">
      <section className="login-card" aria-labelledby="login-title">
        <header className="login-heading">
          <img
            className="login-logo"
            src={theme === 'dark' ? '/purchase-logo-dark.png' : '/purchase-logo.png'}
            alt="Purchase & Price Manager"
          />
          <h1 id="login-title">Welcome back</h1>
          <p>Sign in to Purchase &amp; Price Manager</p>
        </header>

        <form className="login-form" onSubmit={(event) => void submit(event)}>
          <div className="login-field">
            <label htmlFor="login-username">Username</label>
            <input
              id="login-username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Enter your username"
              required
            />
          </div>
          <div className="login-field">
            <label htmlFor="login-password">Password</label>
            <div className="login-password-field">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
              />
              <button
                className="password-toggle"
                type="button"
                aria-controls="login-password"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button login-submit" type="submit" disabled={pending}>
            {pending ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  )
}
