import React, { useState } from 'react'
import { ChevronDown, Folder, PenLine, Plus } from 'lucide-react'

export default function QuickNote({ save, categories }) {
  const [body, setBody] = useState('')
  const [category, setCategory] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function capture(event) {
    event?.preventDefault()
    if (!body.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await save(body, Number(category) || null)
      setBody('')
      setCategory('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="quick" aria-labelledby="quick-title">
      <div className="quick-head">
        <span className="quick-icon">
          <PenLine size={20} />
        </span>
        <div>
          <h2 id="quick-title">Quick Note</h2>
        </div>
      </div>
      <form onSubmit={capture}>
        <textarea
          aria-label="Quick note text"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={20000}
          placeholder="Write something to remember…"
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter')
              capture(event)
          }}
        />
        <div className="quick-actions">
          <label className="quick-target">
            <Folder size={16} />
            <select
              aria-label="Save quick note to"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">Save to Inbox</option>
              {categories
                .filter(
                  (item) => !item.locked || item.name !== 'Locked category',
                )
                .map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
            <ChevronDown size={14} />
          </label>
          <div>
            <kbd>Ctrl / ⌘ + Enter</kbd>
            <button className="button primary" disabled={busy || !body.trim()}>
              <Plus size={17} />
              {busy ? 'Saving…' : 'Save note'}
            </button>
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  )
}
