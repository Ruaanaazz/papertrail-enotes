import React from 'react'
import {
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ClipboardList,
  LockKeyhole,
  NotebookPen,
  Pin,
  ShoppingBag,
  Star,
} from 'lucide-react'
import { isInbox, layouts } from './notes-model.mjs'

export default function NoteCard({ note, category, onOpen }) {
  const Icon = note.hidden
    ? LockKeyhole
    : {
        SHOPPING: ShoppingBag,
        CHECKLIST: ClipboardList,
        TIMETABLE: CalendarDays,
        ANALYTICS: ChartNoAxesColumnIncreasing,
      }[note.layout] || NotebookPen
  return (
    <button
      className={'note-card tint-' + (note.hidden ? 'lavender' : note.color)}
      onClick={() => onOpen(note)}
    >
      <span className="note-top">
        <span className="note-icon">
          <Icon size={18} />
        </span>
        {note.pinned && <Pin size={15} className="pin" />}
        {note.favorite && <Star size={15} fill="currentColor" />}
      </span>
      <strong>{note.hidden ? 'Locked note' : note.title}</strong>
      <p>
        {note.hidden
          ? 'Unlock to view this note.'
          : note.body ||
            (note.details?.length
              ? note.details
                  .slice(0, 3)
                  .map((row) => row.text)
                  .join(' · ')
              : 'Empty note')}
      </p>
      <span className="note-foot">
        {note.hidden
          ? 'Private'
          : category?.name || (isInbox(note) ? 'Inbox' : layouts[note.layout])}
        <ArrowUpRight size={15} />
      </span>
    </button>
  )
}
