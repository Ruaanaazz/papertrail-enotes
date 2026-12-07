import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import { api } from './api'
import Auth from './Auth'
import Loading from './Loading'
import Workspace from './Workspace'
import './tailwind.css'
import './styles.css'
import './workspace.css'
import './editor.css'
import './entry-flow.css'

function App() {
  const [account, setAccount] = useState(undefined)
  const [theme, setTheme] = useState(
    () => localStorage.getItem('papertrail-theme') || 'system',
  )
  useEffect(() => {
    const signOut = () => setAccount(null)
    window.addEventListener('papertrail:session-ended', signOut)
    return () => window.removeEventListener('papertrail:session-ended', signOut)
  }, [])
  useEffect(() => {
    api('/account/me')
      .then(setAccount)
      .catch(() => setAccount(null))
  }, [])
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const update = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme
    }
    localStorage.setItem('papertrail-theme', theme)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [theme])
  if (account === undefined) return <Loading label="Opening Papertrail…" />
  return account ? (
    <Workspace
      account={account}
      onSignOut={() => setAccount(null)}
      theme={theme}
      setTheme={setTheme}
    />
  ) : (
    <Auth onLogin={setAccount} />
  )
}
createRoot(document.getElementById('root')).render(<App />)
