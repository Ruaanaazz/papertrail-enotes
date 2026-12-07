import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import '@fontsource-variable/fraunces'
import {
  ArrowRight, ArrowUpRight, CalendarDays, Clock3, Code2, Download, Folder,
  Inbox, Link2, LockKeyhole, NotebookPen, Pin, Plus, Sparkles, Sun, Moon,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import NoteCard from './NoteCard'
import QuickNote from './QuickNote'
import { layouts } from './notes-model.mjs'
import './home.css'
import './desk.css'

type Layout = keyof typeof layouts
type Category = { id: number; name: string; color: string; locked?: boolean }
type Note = {
  id: number; title: string; body?: string; color?: string; category_id?: number
  layout: Layout; pinned?: boolean; favorite?: boolean; hidden?: boolean
  details?: { text?: string }[]
}
type Task = { id: number; title: string }
type Props = {
  name: string; clock: number; categories: Category[]; categoryCounts: Record<number, number>
  recent: Note[]; pinned: Note[]; review: Note[]; today: Task[]; finishedToday: number; totalToday: number
  onGo: (page: string | number) => void; onOpen: (note: Note) => void
  onAddCategory: () => void; onAddTask: () => void; onExport: () => void
  onCompleteTask: (task: Task) => void; onCapture: (body: string, category: number | null) => Promise<void>
}

function SectionTitle({ Icon, title, action, onAction }: {
  Icon: LucideIcon; title: string; action?: string; onAction?: () => void
}) {
  return <div className="cozy-section-title flex flex-wrap items-center justify-between gap-3">
    <h2 className="flex items-center gap-2"><Icon size={19} strokeWidth={1.65}/>{title}</h2>
    {action && <button className="text-button" onClick={onAction}>{action}<ArrowRight size={15}/></button>}
  </div>
}

function captureType(note: Note) {
  if (note.layout !== 'PLAIN') return { label: layouts[note.layout], Icon: NotebookPen }
  if (/^```/m.test(note.body || '')) return { label: 'Code snippet', Icon: Code2 }
  if (/https?:\/\/\S+/i.test(note.body || '')) return { label: 'Link', Icon: Link2 }
  return { label: 'Quick note', Icon: NotebookPen }
}

export function NotebookFolders({ categories, categoryCounts, onGo, onAddCategory, standalone = false }:
  Pick<Props, 'categories' | 'categoryCounts' | 'onGo' | 'onAddCategory'> & { standalone?: boolean }) {
  const reduced = useReducedMotion()
  const lift = reduced ? undefined : { y: -5 }
  const spring = { type: 'spring', stiffness: 400, damping: 25 } as const
  return <section className="cozy-enter cozy-section" aria-label="Notebooks" id="desk-notebooks">
      {standalone
        ? <div className="page-heading"><div><h1>Notebooks</h1><p>Open a folder to find its notes and board.</p></div>
            <button className="button primary" onClick={onAddCategory}><Plus size={16}/> New notebook</button></div>
        : <SectionTitle Icon={Folder} title="Notebooks" action="New notebook" onAction={onAddCategory}/>}
      <div className="cozy-notebooks grid gap-4">
        {categories.map(category=>{
          const count = categoryCounts[category.id] || 0
          return <motion.button whileHover={lift} transition={spring} key={category.id} className={'cozy-folder tint-' + category.color} onClick={()=>onGo(category.id)}>
            <span className="cozy-tab" aria-hidden="true"/>
            <span className="cozy-folder-icon">{category.locked ? <LockKeyhole size={22} strokeWidth={1.6}/> : <Folder size={22} strokeWidth={1.6}/>}</span>
            <ArrowUpRight className="cozy-folder-arrow" size={17}/>
            <strong>{category.name}</strong>
            <small>{category.locked ? 'PIN protected' : count + (count===1 ? ' note' : ' notes')}</small>
          </motion.button>
        })}
        {!categories.length && <button className="cozy-folder cozy-folder-empty" onClick={onAddCategory}><Plus size={22}/><strong>Create a notebook</strong></button>}
      </div>
    </section>
}

export default function Home({
  name, clock, categories, categoryCounts, recent, pinned, review, today,
  finishedToday, totalToday, onGo, onOpen, onAddCategory, onAddTask, onExport, onCompleteTask, onCapture,
}: Props) {
  const reduced = useReducedMotion()
  const lift = reduced ? undefined : { y: -5 }
  const spring = { type: 'spring', stiffness: 400, damping: 25 } as const
  const date = new Intl.DateTimeFormat(undefined,{weekday:'long',month:'long',day:'numeric'}).format(clock)
  const hour = new Date(clock).getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const MoodIcon = hour < 18 ? Sun : Moon
  const percentage = totalToday ? Math.round(finishedToday / totalToday * 100) : 0

  return <div className="cozy-home grid gap-7 xl:gap-9">
    <section className="cozy-hero cozy-enter grid items-center gap-5 p-5 sm:p-7 xl:grid-cols-[0.86fr_1.14fr] xl:gap-8" aria-label="Home">
      <div className="cozy-hero-copy">
        <div className="cozy-mood inline-flex items-center gap-2"><MoodIcon size={15} strokeWidth={1.7}/>{date}</div>
        <h1>{greeting}, <em>{name.trim().split(/\s+/)[0] || 'friend'}.</em></h1>
        <p>What’s on your mind today?</p>
        <button className="button ghost cozy-export" onClick={onExport}><Download size={16}/> Export notes</button>
      </div>
      <QuickNote categories={categories} save={onCapture}/>
    </section>

    <NotebookFolders {...{categories, categoryCounts, onGo, onAddCategory}} />

    <div className="cozy-widgets grid gap-4 md:grid-cols-[1.12fr_0.88fr]">
      <section className="cozy-widget cozy-focus cozy-enter p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 className="flex items-center gap-2"><CalendarDays size={19} strokeWidth={1.65}/> Daily Quest</h2>
          <button className="icon small" aria-label="Add task" onClick={onAddTask}><Plus size={19}/></button>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="focus-ring" style={{'--focus-progress': percentage + '%'} as React.CSSProperties}
            role="progressbar" aria-label="Today’s tasks completed" aria-valuenow={percentage}>
            {totalToday ? <span key={finishedToday} className={finishedToday ? "quest-stamp" : undefined}>{finishedToday}/{totalToday}</span> : <Sparkles size={20}/>}
          </div>
          <div className="cozy-task-list">
            {today.length ? today.slice(0,3).map(task=><label className="task-mini" key={task.id}>
              <input type="checkbox" checked={false} onChange={()=>onCompleteTask(task)}/>{task.title}
            </label>) : <p>{totalToday ? 'Today’s tasks are complete.' : 'Nothing due today.'}</p>}
          </div>
        </div>
        {today.length > 3 && <p>{today.length - 3} more open {today.length === 4 ? 'task' : 'tasks'}</p>}
        <button className="text-button" onClick={()=>onGo('Tasks')}>Today’s tasks <ArrowRight size={14}/></button>
        <button className="text-button" onClick={()=>onGo('Upcoming')}>Upcoming tasks <ArrowRight size={14}/></button>
      </section>
      <section className="cozy-widget cozy-review cozy-enter p-5 sm:p-6">
        <span className="cozy-review-icon"><Inbox size={22} strokeWidth={1.65}/></span>
        <h2>Inbox review</h2>
        <p>{review.length ? review.length + (review.length === 1 ? ' note is' : ' notes are') + ' ready to sort.' : 'You’re caught up on older quick notes.'}</p>
        <button className="button ghost" onClick={()=>onGo(review.length ? 'Review Inbox' : 'Inbox')}>
          {review.length ? 'Review notes' : 'Open Inbox'} <ArrowUpRight size={16}/>
        </button>
      </section>
    </div>

    <section className="cozy-section cozy-enter">
      <SectionTitle Icon={Clock3} title="Recent captures" action="Open Inbox" onAction={()=>onGo('Inbox')}/>
      {recent.length ? <div className="cozy-notes grid gap-4">
        {recent.map(note=>{
          const {label,Icon}=captureType(note)
          return <motion.button whileHover={lift} transition={spring} className={'cozy-sticky tint-' + (note.color || 'lavender')} style={{'--paper-tilt': ((note.id % 7) - 3) * 0.5 + 'deg'} as React.CSSProperties} aria-label={note.title} key={note.id} onClick={()=>onOpen(note)}>
            <span className="cozy-tape" aria-hidden="true"/>
            <span className="cozy-capture-type flex items-center gap-2"><Icon size={15} strokeWidth={1.7}/>{label}</span>
            <strong>{note.title}</strong>
            {note.body && note.body !== note.title && <p>{note.body}</p>}
            <ArrowUpRight className="cozy-sticky-arrow" size={16}/>
          </motion.button>
        })}
      </div> : <div className="empty compact"><Inbox size={21}/><p>Quick notes you save will show up here.</p></div>}
    </section>

    <section className="cozy-section cozy-enter">
      <SectionTitle Icon={Pin} title="Pinned notes" action="All notes" onAction={()=>onGo('All notes')}/>
      {pinned.length ? <div className="cozy-notes grid gap-4">
        {pinned.slice(0,4).map(note=><NoteCard key={note.id} note={note} category={categories.find(item=>item.id===note.category_id)} onOpen={onOpen}/>)}
      </div> : <div className="empty compact"><Pin size={21}/><p>Pin a note to keep it here.</p></div>}
    </section>
  </div>
}
