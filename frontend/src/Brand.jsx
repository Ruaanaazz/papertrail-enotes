import React from 'react'
import { NotebookPen } from 'lucide-react'

export default function Brand() {
  return (
    <div className="brand">
      <div className="brand-icon">
        <NotebookPen size={21} strokeWidth={2.1} />
      </div>
      <div>
        Papertrail<span>NOTES & TASKS</span>
      </div>
    </div>
  )
}
