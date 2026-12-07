import React, { useState } from 'react'
import { ArrowRight, BookOpen, Check, NotebookPen, Sparkles } from 'lucide-react'
import { api } from './api'
import Brand from './Brand'
import Loading from './Loading'

export default function Auth({ onLogin }) {
  const query = new URLSearchParams(location.search)
  const [mode, setMode] = useState(
    query.has('verify')
      ? 'verify'
      : query.has('reset')
        ? 'reset'
        : query.get('mode') === 'register'
          ? 'register'
          : 'login',
  )
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [opening, setOpening] = useState(false)
  const titles = {
    login: 'Welcome back',
    register: 'Create your workspace',
    verify: 'Verify your email',
    reset: 'Choose a new password',
    forgot: 'Reset your password',
    resend: 'Resend verification',
  }
  async function submit(event) {
    event?.preventDefault()
    const form = event
      ? Object.fromEntries(new FormData(event.currentTarget))
      : {}
    setBusy(true)
    setOpening(mode === 'login')
    setError('')
    setNotice('')
    try {
      if (mode === 'login') {
        const account = await api('/account/login', 'POST', form)
        onLogin(account)
      } else {
        if (mode === 'verify' || mode === 'reset') form.token = query.get(mode)
        await api('/account/' + mode, 'POST', form)
        if (mode === 'verify' || mode === 'reset') {
          history.replaceState(null, '', '/')
          setMode('login')
          setNotice(
            mode === 'verify'
              ? 'Email verified. You can sign in.'
              : 'Password updated. You can sign in.',
          )
        } else {
          history.replaceState(null, '', '/')
          setMode('login')
          setNotice(
            'If the address is eligible, check your email for the next step.',
          )
        }
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
      setOpening(false)
    }
  }
  if (opening) return <Loading label="Signing in…" />
  return (
    <div className="auth-shell playful-entry">
      <aside className="entry-paper-scene" aria-hidden="true">
        <div className="entry-paper-stack">
          <div className="entry-paper entry-paper-back"><BookOpen size={34}/></div>
          <div className="entry-paper entry-paper-list"><Check size={22}/><i/><Check size={22}/><i/><Check size={22}/><i/></div>
          <div className="entry-paper entry-paper-front"><NotebookPen size={42}/><i/><i/><i/></div>
          <Sparkles className="entry-sparkles" size={43}/>
        </div>
      </aside>
      <section className="auth-left">
        <Brand />
        <div className="auth-form">
          <h1>{titles[mode]}</h1>
          <p>Capture notes, organize your ideas, and turn them into plans.</p>
          {notice && (
            <p className="success" role="status">
              {notice}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <form onSubmit={submit}>
            {mode === 'register' && (
              <label>
                Name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={80}
                />
              </label>
            )}
            {!['verify', 'reset'].includes(mode) && (
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                />
              </label>
            )}
            {['login', 'register', 'reset'].includes(mode) && (
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                  required
                  maxLength={72}
                  minLength={mode === 'login' ? undefined : 10}
                />
              </label>
            )}
            <button className="button primary auth-submit" disabled={busy}>
              {mode === 'login'
                ? 'Sign in'
                : mode === 'verify'
                  ? 'Verify email'
                  : mode === 'register'
                    ? 'Create account'
                    : 'Continue'}{' '}
              <ArrowRight size={17} />
            </button>
          </form>
          {mode === 'login' ? (
            <div className="auth-links">
              <a href="/?mode=register">Create an account</a>
              <button onClick={() => setMode('forgot')}>
                Forgot password?
              </button>
              <button onClick={() => setMode('resend')}>
                Resend verification
              </button>
            </div>
          ) : (
            <a className="button ghost" href="/">
              {mode === 'register'
                ? 'Already have an account? Sign in'
                : 'Back to sign in'}
            </a>
          )}
        </div>
        <footer className="auth-credit">
          Made by <strong>ruaanaaz</strong>
        </footer>
      </section>
    </div>
  )
}
