import React from 'react'
import { NotebookPen } from 'lucide-react'

export default function Loading({ label = 'Opening your workspace…' }) {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <span className="loading-emblem">
        <NotebookPen size={26} />
      </span>
      <strong>{label}</strong>
      <span className="loading-runner" aria-hidden="true">
        <i />
      </span>
    </div>
  )
}
