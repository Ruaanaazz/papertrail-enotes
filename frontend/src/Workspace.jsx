import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Archive,
  ArrowDownToLine,
  Check,
  ChevronRight,
  ClipboardList,
  House,
  Folder,
  CalendarDays,
  Inbox,
  LayoutGrid,
  List,
  LockKeyhole,
  LogOut,
  Menu,
  Moon,
  NotebookPen,
  Plus,
  Search,
  Settings,
  Share2,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import Brainstorm from './Brainstorm'
import { Network } from 'lucide-react'
import Loading from './Loading'
import {notePdf,saveDownload,summarizeRow} from './note-export'
import WorkspaceHelp from './WorkspaceHelp'
import NotebookBoard from './NotebookBoard'
import { api, resetToken } from './api'
import { Editor } from './Editor'
import Dialog from './Dialog'
import {
  colors,
  isInbox,
  layouts,
  localDate,
  needsReview,
} from './notes-model.mjs'
import Brand from './Brand'
import Home, { NotebookFolders } from './Home'
import NoteCard from './NoteCard'

const initial = {
  categories: [],
  notes: [],
  shared: [],
  invitations: [],
  unlocked: false,
}
const nav = [
  ['Home', House, 'Scratchpad'],
  ['Notebooks', Folder],
  ['Inbox', Inbox],
  ['All notes', LayoutGrid],
  ['Tasks', ClipboardList, 'Daily Quest'],
  ['Upcoming', CalendarDays, 'Upcoming tasks'],
  ['Favorites', Star],
  ['Brainstorm', Network],
  ['Shared with me', Share2],
  ['Archive', Archive],
  ['Trash', Trash2],
]
const blank = {
  title: '',
  body: '',
  layout: 'PLAIN',
  details: [],
  color: 'lavender',
  category_id: null,
}

function TaskForm({ task, onClose, onSave }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog title={task.id ? 'Edit task' : 'New task'} onClose={onClose}>
      <form
        className="stack-form"
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          setError('')
          try {
            await onSave({
              ...Object.fromEntries(new FormData(event.target)),
              id: task.id,
              note_id: task.note_id,
            })
            onClose()
          } catch (err) {
            setError(err.message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          Task name
          <input
            name="title"
            required
            maxLength={180}
            defaultValue={task.title}
          />
        </label>
        <label>
          Priority
          <select name="priority" defaultValue={task.priority || 'MEDIUM'}>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </select>
        </label>
        <label>
          Status
          <select name="status" defaultValue={task.status || 'TODO'}>
            <option value="TODO">To Do</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="COMPLETED">Completed</option>
          </select>
        </label>
        <label>
          Due date
          <input name="due_on" type="date" defaultValue={task.due_on || ''} />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="button primary" disabled={busy}>
          Save task
        </button>
      </form>
    </Dialog>
  )
}

export default function Workspace({ account, onSignOut, theme, setTheme }) {
  const reduceMotion = useReducedMotion()
  const journalPage = useRef(null)
  const [state, setState] = useState(initial)
  const [ready, setReady] = useState(false)
  const [help, setHelp] = useState(false)
  const [brainDirty, setBrainDirty] = useState(false)
  const [tasks, setTasks] = useState([])
  const [page, setPage] = useState('Home')
  const [boardId, setBoardId] = useState(null)
  const [boardRevision, setBoardRevision] = useState(0)
  const [query, setQuery] = useState('')
  const [note, setNote] = useState(null)
  const [category, setCategory] = useState(null)
  const [task, setTask] = useState(null)
  const [pin, setPin] = useState(null)
  const [profile, setProfile] = useState(account)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [modalError, setModalError] = useState('')
  const [view, setView] = useState('grid')
  const [limit, setLimit] = useState(12)
  const [menu, setMenu] = useState(false)
  const [settings, setSettings] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [printRows, setPrintRows] = useState([])
  const [clock, setClock] = useState(Date.now())
  useEffect(() => {
    const clearPrint = () => setPrintRows([])
    window.addEventListener('afterprint', clearPrint)
    return () => window.removeEventListener('afterprint', clearPrint)
  }, [])
  const searchRef = useRef(null)
  const requestId = useRef(0)
  const notify = (message) => setNotice(message)
  const fetchState = useCallback(async () => {
    const key = ++requestId.current
    const data = await api('/workspace')
    if (key === requestId.current) {
      setState(data)
      setNote((current) => {
        if (!current?.id) return current
        const updated = (
          current.can_edit === undefined ? data.notes : data.shared
        ).find((item) => item.id === current.id)
        return updated && !updated.hidden
          ? current.can_edit === updated.can_edit
            ? current
            : updated
          : null
      })
    }
    return data
  }, [])
  const taskRequestId = useRef(0)
  const fetchTasks = useCallback(async () => {
    const key = ++taskRequestId.current
    const next = await api('/tasks')
    if (key === taskRequestId.current) setTasks(next)
  }, [])
  const refresh = useCallback(async () => {
    await Promise.all([fetchState(), fetchTasks()])
  }, [fetchState, fetchTasks])
  useEffect(() => {
    let current = true
    refresh()
      .catch((err) => {
        if (current) setError(err.message)
      })
      .finally(() => {
        if (current) setReady(true)
      })
    const tick = setInterval(() => {
      setClock(Date.now())
      fetchState().catch(() => {})
    }, 15000)
    const focused = () => refresh().catch(() => {})
    window.addEventListener('focus', focused)
    return () => {
      current = false
      clearInterval(tick)
      window.removeEventListener('focus', focused)
    }
  }, [refresh, fetchState])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3500)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    function shortcut(event) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'k' &&
        !document.querySelector('[role=dialog]')
      ) {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const go = (next) => {
    if (
      page === 'Brainstorm' &&
      next !== page &&
      brainDirty &&
      !window.confirm('Leave Brainstorm without saving?')
    )
      return false
    setBoardId(null)
    setPage(next)
    if (!reduceMotion && next !== page) {
      journalPage.current?.animate(
        [{ opacity: 0.5, transform: 'perspective(1400px) rotateY(-4deg) translateY(6px)' },
         { opacity: 1, transform: 'perspective(1400px) rotateY(0) translateY(0)' }],
        { duration: 340, easing: 'cubic-bezier(.16,1,.3,1)' },
      )
    }
    setQuery('')
    setLimit(12)
    setMenu(false)
    return true
  }
  const run = async (work) => {
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err.message)
    }
  }
  const dismissPin = () => {
    setPin(null)
    setModalError('')
  }
  const pinGate = (action) => {
    if (state.unlocked) {
      action?.()
      return
    }
    setModalError('')
    setPin({ make: !profile.hasPin, action })
  }
  const open = (target) => {
    if (target.hidden) {
      pinGate(async () => {
        setNote(await api('/notes/' + target.id))
      })
      return
    }
    run(async () => setNote(await api('/notes/' + target.id)))
  }
  const editCategory = (item) => {
    if (item?.locked && !state.unlocked) {
      pinGate(async () => {
        const latest = await fetchState()
        setCategory(latest.categories.find((value) => value.id === item.id))
      })
    } else setCategory(item || { name: '', color: 'lavender' })
  }
  const inbox = state.notes.filter(isInbox)
  const review = state.notes.filter((item) => needsReview(item, clock))
  const active = state.notes.filter((item) => item.state === 'ACTIVE')
  const pinned = active.filter((item) => item.pinned && !item.hidden)
  const recent = active
    .filter((item) => item.quick && !item.hidden)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 4)
  const hiddenNoteIds = new Set(state.notes.filter(item => item.hidden).map(item => item.id))
  const visibleTasks = tasks.filter(item => !hiddenNoteIds.has(item.note_id))
  const dateToday = localDate(new Date(clock))
  const todayTasks = visibleTasks.filter(item => item.due_on === dateToday)
  const openTasks = todayTasks.filter(item => item.status !== 'COMPLETED')
  const completedTasks = todayTasks.length - openTasks.length
  const isTaskPage = !query && (page === 'Tasks' || page === 'Upcoming')
  const addTodayTask = () => setTask({ due_on: dateToday })
  const categoryCounts = active.reduce((counts, note) => {
    if (!note.hidden && note.category_id != null) {
      counts[note.category_id] = (counts[note.category_id] || 0) + 1
    }
    return counts
  }, {})
  const currentCategory =
    typeof page === 'number'
      ? state.categories.find((item) => item.id === page)
      : null
  const boardNotebook = state.categories.find((item) => item.id === boardId)
  function openBoard(id) {
    const item = state.categories.find((category) => category.id === id)
    if (!item) return
    const open = () => {
      if (go(id)) setBoardId(id)
    }
    if (item.locked && !state.unlocked) pinGate(open)
    else open()
  }

  const results = query.trim()
    ? active
        .concat(state.shared)
        .filter(
          (item) =>
            !item.hidden &&
            [
              item.title,
              item.body,
              state.categories.find((c) => c.id === item.category_id)?.name,
              ...(item.details || []).map((row) => row.text),
            ].some((value) =>
              value?.toLowerCase().includes(query.trim().toLowerCase()),
            ),
        )
    : page === 'Archive'
      ? state.notes.filter((item) => item.state === 'ARCHIVE')
      : page === 'Trash'
        ? state.notes.filter((item) => item.state === 'TRASH')
        : page === 'Shared with me'
          ? state.shared
          : page === 'Favorites'
            ? active.filter((item) => item.favorite)
            : page === 'Inbox'
              ? inbox
              : page === 'Review Inbox'
                ? review
                : currentCategory
                  ? active.filter((item) => item.category_id === page)
                  : active
  const organize = async (item, data) => {
    await api('/notes/' + item.id, 'PATCH', data)
    await fetchState()
    notify(
      data.snooze
        ? 'Kept in Inbox.'
        : data.state === 'TRASH'
          ? 'Moved to Trash.'
          : 'Note organized.',
    )
  }
  const saveTask = async (item) => {
    await api(
      item.id ? '/tasks/' + item.id : '/tasks',
      item.id ? 'PUT' : 'POST',
      item,
    )
    await fetchTasks()
    notify('Task saved.')
  }
  async function signOut() {
    if (brainDirty && !window.confirm('Sign out without saving Brainstorm?')) return
    await api('/account/signout', 'POST')
    resetToken()
    onSignOut()
  }
  const print = (items) => {
    setPrintRows(items)
    setExportOpen(false)
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()))
  }
  const excel = async (items) => {
    const { default: writeXlsxFile } = await import('write-excel-file/browser')
    const columns = [30, 55, 20, 55].map(width => ({ width }))
    const heading = ['Title', 'Description', 'Layout', 'Items and details']
      .map(value => ({ value, fontWeight: 'bold' }))
    const rows = items.map(item => [
      item.title,
      item.body || '',
      layouts[item.layout] || 'Note',
      (item.details || []).map(summarizeRow).join('\n'),
    ].map(value => ({ value, wrap: true, alignVertical: 'top' })))
    const blob = await writeXlsxFile([heading, ...rows], { sheet: 'Notes', columns }).toBlob()
    saveDownload(blob, 'papertrail-notes.xlsx')
    setExportOpen(false)
    notify('Excel exported.')
  }
  const selectExport = async (format, selectedNote) => {
    const data = await fetchState()
    const eligible = data.notes.filter(
      (item) => item.state === 'ACTIVE' && !item.hidden,
    )
    const items = selectedNote
      ? eligible.filter((item) => item.id === Number(selectedNote))
      : eligible
    if (!items.length) throw new Error('No accessible notes to export.')
    if (format === 'pdf') print(items)
    else if (format === 'download-pdf') {
      saveDownload(await notePdf(items),'papertrail-notes.pdf')
      setExportOpen(false)
      notify('PDF downloaded.')
    } else await excel(items)
  }
  const renderCards = (list) => (
    <div className={'note-grid ' + (view === 'list' ? 'as-list' : '')}>
      {list.map((item) => (
        <NoteCard
          key={item.id}
          note={item}
          category={state.categories.find((c) => c.id === item.category_id)}
          onOpen={open}
        />
      ))}
    </div>
  )
  const title = query
    ? 'Search results'
    : currentCategory?.name || nav.find(([item]) => item === page)?.[2] || (typeof page === 'number' ? 'Category' : page)
  if (!ready) return <Loading />
  return (
    <div className="app-shell">
      {menu && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={'sidebar journal-tabs ' + (menu ? 'sidebar-open' : '')}>
        <Brand />
        <div className="sidebar-scroll">
          <div className="nav-label">WORKSPACE</div>
          <nav aria-label="Workspace">
            {nav.map(([item, Icon, label]) => (
              <button
                key={item}
                className={
                  'nav-item journal-tab ' + ((page === item || (item === 'Notebooks' && currentCategory)) && !query ? 'active' : '')
                }
                onClick={() => go(item)}
                aria-current={(page === item || (item === 'Notebooks' && currentCategory)) && !query ? 'page' : undefined}
              >
                <Icon size={18} />
                <span>{label || item}</span>
                {item === 'Inbox' && inbox.length > 0 && (
                  <small>{inbox.length}</small>
                )}
                {item === 'Shared with me' && state.invitations.length > 0 && (
                  <small>{state.invitations.length}</small>
                )}
              </button>
            ))}
          </nav>
        </div>
        <div className="sidebar-bottom">
          <button
            className="nav-item"
            onClick={() => {
              setMenu(false)
              setHelp(true)
            }}
          >
            <NotebookPen size={18} /> Help
          </button>
          <button className="nav-item" onClick={() => { setMenu(false); setSettings(true) }}>
            <Settings size={18} />
            <span>Settings</span>
          </button>
          <div className="profile">
            <div className="avatar">
              {profile.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((name) => name[0]?.toUpperCase())
                .join('')}
            </div>
            <div>
              <b>{profile.name}</b>
              <span>Personal workspace</span>
            </div>
            <button
              className="icon small"
              aria-label="Sign out"
              onClick={() => run(signOut)}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <button
            className="icon mobile-menu"
            aria-label="Open navigation"
            onClick={() => setMenu(true)}
          >
            <Menu size={21} />
          </button>
          <div className="breadcrumb">
            <House size={15} />
            <ChevronRight size={13} />
            <span>{title}</span>
          </div>
          <div className="top-actions">
            <label className="search">
              <Search size={17} />
              <input
                ref={searchRef}
                value={query}
                aria-label="Search notes"
                placeholder="Search notes..."
                onChange={(event) => {
                  if (
                    page === 'Brainstorm' &&
                    brainDirty &&
                    !window.confirm('Leave Brainstorm without saving?')
                  )
                    return
                  setQuery(event.target.value)
                  setLimit(12)
                }}
              />
              {query ? (
                <button
                  className="icon small"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                >
                  <X size={14} />
                </button>
              ) : (
                <kbd>⌘ K</kbd>
              )}
            </label>
            <button
              className="icon theme-switch"
              aria-label="Toggle light or dark mode"
              onClick={() =>
                setTheme(
                  document.documentElement.dataset.theme === 'dark'
                    ? 'light'
                    : 'dark',
                )
              }
            >
              {theme === 'dark' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button
              className="button primary new-button"
              aria-label="New note"
              onClick={() =>
                currentCategory?.locked && !state.unlocked
                  ? pinGate(() =>
                      setNote({ ...blank, category_id: currentCategory.id }),
                    )
                  : setNote({
                      ...blank,
                      category_id: currentCategory?.id || null,
                    })
              }
            >
              <Plus size={18} />
              <span>New note</span>
            </button>
          </div>
        </header>
        <motion.main
          ref={journalPage}
          className="main-content"
          data-view={page === 'Home' && !query ? 'home' : 'collection'}
        >
          {error && (
            <div className="banner error" role="alert">
              {error}
              <button
                className="icon small"
                aria-label="Dismiss error"
                onClick={() => setError('')}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {page === 'Brainstorm' && !query ? (
            <Brainstorm
              onDirty={setBrainDirty}
              onCreateNote={(body) => setNote({ ...blank, title: 'Brainstorm', body })}
            />
          ) : boardNotebook && !query ? (
            <NotebookBoard
              key={boardNotebook.id}
              notebook={boardNotebook}
              categories={state.categories}
              notes={state.notes}
              unlocked={state.unlocked}
              revision={boardRevision}
              onBack={() => setBoardId(null)}
              onNote={open}
              onNew={() => setNote({ ...blank, category_id: boardNotebook.id })}
              onNotebook={openBoard}
              onChanged={fetchState}
            />
          ) : page === 'Notebooks' && !query ? (
            <NotebookFolders standalone categories={state.categories} categoryCounts={categoryCounts}
              onGo={go} onAddCategory={() => editCategory()} />
          ) : page === 'Home' && !query ? (
            <Home
              name={profile.name}
              clock={clock}
              categories={state.categories}
              recent={recent}
              pinned={pinned}
              review={review}
              today={openTasks}
              finishedToday={completedTasks}
              totalToday={todayTasks.length}
              categoryCounts={categoryCounts}
              onExport={() => setExportOpen(true)}
              onGo={go}
              onOpen={open}
              onAddCategory={() => editCategory()}
              onAddTask={addTodayTask}
              onCompleteTask={(item) =>
                run(() => saveTask({ ...item, status: 'COMPLETED' }))
              }
              onCapture={async (body, categoryId) => {
                await api('/notes', 'POST', {
                  ...blank,
                  body,
                  quick: true,
                  category_id: categoryId,
                  color: 'peach',
                })
                await fetchState()
                notify(categoryId ? 'Saved to category.' : 'Saved to Inbox.')
              }}
            />
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <h1>{title}</h1>
                  <p>
                    {page === 'Inbox'
                      ? 'Quick notes with no category yet.'
                      : page === 'Review Inbox'
                        ? 'Decide what to do with older quick notes.'
                        : page === 'Tasks'
                          ? 'Tasks due today.'
                          : page === 'Upcoming'
                            ? 'Future tasks, overdue tasks, and tasks without a due date.'
                          : query
                            ? 'Notes matching “' + query + '”.'
                            : page === 'Shared with me'
                              ? 'Notes you’ve been invited to access.'
                              : 'Your notes, easy to find.'}
                  </p>
                </div>
                <div className="page-actions">
                  {isTaskPage ? (
                    <button
                      className="button primary"
                      onClick={page === 'Tasks' ? addTodayTask : () => setTask({})}
                    >
                      <Plus size={17} /> New task
                    </button>
                  ) : (
                    <>
                      {currentCategory && (
                        <button
                          className="button primary"
                          onClick={() => openBoard(currentCategory.id)}
                        >
                          <LayoutGrid size={17} /> Open board
                        </button>
                      )}
                      {currentCategory && (
                        <button
                          className="button soft"
                          onClick={() => editCategory(currentCategory)}
                        >
                          <Settings size={16} /> Notebook settings
                        </button>
                      )}
                      {page === 'All notes' && !query && (
                        <button
                          className="button soft"
                          onClick={() => setExportOpen(true)}
                        >
                          <ArrowDownToLine size={16} /> Export
                        </button>
                      )}
                      {!['Inbox', 'Review Inbox'].includes(page) && (
                        <div className="view-toggle" aria-label="Note view">
                          <button
                            className={
                              'icon ' + (view === 'grid' ? 'selected' : '')
                            }
                            aria-label="Grid view"
                            aria-pressed={view === 'grid'}
                            onClick={() => setView('grid')}
                          >
                            <LayoutGrid size={17} />
                          </button>
                          <button
                            className={
                              'icon ' + (view === 'list' ? 'selected' : '')
                            }
                            aria-label="List view"
                            aria-pressed={view === 'list'}
                            onClick={() => setView('list')}
                          >
                            <List size={17} />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
              {page === 'Shared with me' &&
                !query &&
                state.invitations.map((invite) => (
                  <div className="banner invite" key={invite.id}>
                    <Share2 size={19} />
                    <div>
                      <b>{invite.title}</b>
                      <p>
                        Invited by {invite.owner_name} ·{' '}
                        {invite.can_edit ? 'Can edit' : 'Can view'}
                      </p>
                    </div>
                    <button
                      className="button primary"
                      onClick={() =>
                        run(async () => {
                          await api('/invites/' + invite.id, 'POST')
                          await fetchState()
                          notify('Invitation accepted.')
                        })
                      }
                    >
                      Accept
                    </button>
                  </div>
                ))}
              {isTaskPage ? (
                <TaskList
                  tasks={page === 'Tasks' ? todayTasks : visibleTasks.filter(item => item.due_on !== dateToday)}
                  edit={setTask}
                  save={(item) => run(() => saveTask(item))}
                  remove={(item) =>
                    run(async () => {
                      if (window.confirm('Delete this task?')) {
                        await api('/tasks/' + item.id, 'DELETE')
                        await fetchTasks()
                      }
                    })
                  }
                  openNote={(id) =>
                    run(async () => open(await api('/notes/' + id)))
                  }
                />
              ) : results.length === 0 ? (
                <div className="empty">
                  <Inbox size={28} />
                  <h2>{query ? 'No matching notes' : 'Nothing here yet'}</h2>
                  <p>
                    {query
                      ? 'Try a shorter search.'
                      : 'Notes will appear here as you use Papertrail.'}
                  </p>
                </div>
              ) : ['Inbox', 'Review Inbox'].includes(page) && !query ? (
                <div className="inbox-list">
                  {results.slice(0, limit).map((item) => (
                    <article className="inbox-row" key={item.id}>
                      <button
                        className="inbox-title"
                        onClick={() => open(item)}
                      >
                        <span
                          className={
                            'capture-icon tint-' + (item.color || 'lavender')
                          }
                        >
                          <NotebookPen size={18} />
                        </span>
                        <span>
                          <b>{item.title}</b>
                          <small>{item.body}</small>
                        </span>
                      </button>
                      <select
                        aria-label={'Move ' + item.title + ' to category'}
                        value=""
                        onChange={(event) => {
                          if (event.target.value)
                            run(() =>
                              organize(item, {
                                category_id: Number(event.target.value),
                              }),
                            )
                        }}
                      >
                        <option value="">Move to category</option>
                        {state.categories
                          .filter((c) => !c.locked || state.unlocked)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                      <button
                        className="button soft"
                        onClick={() =>
                          run(() => organize(item, { snooze: true }))
                        }
                      >
                        Keep
                      </button>
                      <button
                        className="icon danger"
                        aria-label={'Trash ' + item.title}
                        onClick={() =>
                          run(() => organize(item, { state: 'TRASH' }))
                        }
                      >
                        <Trash2 size={17} />
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
                renderCards(results.slice(0, limit))
              )}
              {results.length > limit && !isTaskPage && (
                <button
                  className="button soft load-more"
                  onClick={() => setLimit(limit + 12)}
                >
                  Show more notes
                </button>
              )}
            </>
          )}
          {!boardNotebook && (
            <footer className="board-credit">
              Made by <strong>ruaanaaz</strong>
            </footer>
          )}
        </motion.main>
      </div>
      {help && <WorkspaceHelp onClose={() => setHelp(false)} />}
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
      {note && (
        <div className={pin || task ? 'covered-dialog' : ''}>
          <Editor
            key={note.id || 'new'}
            note={note}
            notes={state.notes}
            categories={state.categories}
            onClose={() => setNote(null)}
            changed={async () => {
              await fetchState()
              if (boardId) setBoardRevision((value) => value + 1)
            }}
            onPin={pinGate}
            onNotice={notify}
            onTask={setTask}
          />
        </div>
      )}
      {task && (
        <TaskForm task={task} onClose={() => setTask(null)} onSave={saveTask} />
      )}
      {category && (
        <CategoryForm
          category={category}
          onClose={() => setCategory(null)}
          onSave={async (data) => {
            await api(
              category.id ? '/categories/' + category.id : '/categories',
              category.id ? 'PATCH' : 'POST',
              data,
            )
            await fetchState()
            notify('Category saved.')
          }}
          onDelete={async () => {
            await api('/categories/' + category.id, 'DELETE')
            await fetchState()
            go('Home')
            notify('Category removed. Its notes were kept.')
          }}
          canLock={state.unlocked}
        />
      )}
      {pin && (
        <Dialog
          title={pin.make ? 'Set a private PIN' : 'Unlock private notes'}
          onClose={dismissPin}
        >
          <form
            className="stack-form"
            onSubmit={async (event) => {
              event.preventDefault()
              setModalError('')
              try {
                await api(
                  '/account/' + (pin.make ? 'pin' : 'unlock'),
                  'POST',
                  Object.fromEntries(new FormData(event.target)),
                )
                setProfile(await api('/account/me'))
                await refresh()
                const action = pin.action
                dismissPin()
                await action?.()
              } catch (err) {
                setModalError(err.message)
              }
            }}
          >
            <p>Your PIN unlocks private notes for five minutes.</p>
            {pin.make && !profile.demo && (
              <label>
                Account password
                <input
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                />
              </label>
            )}
            <label>
              PIN
              <input
                name="pin"
                type="password"
                inputMode="numeric"
                pattern="[0-9]{6,8}"
                maxLength={8}
                required
              />
            </label>
            {modalError && (
              <p className="error" role="alert">
                {modalError}
              </p>
            )}
            <button className="button primary">
              {pin.make ? 'Save PIN' : 'Unlock'}
            </button>
          </form>
        </Dialog>
      )}
      {settings && (
        <Dialog title="Settings" onClose={() => setSettings(false)}>
          <div className="stack-form">
            <label>
              Appearance
              <select
                value={theme}
                onChange={(event) => setTheme(event.target.value)}
              >
                <option value="system">Follow system</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
            <div className="inline-form">
              <button
                className="button soft"
                onClick={() => {
                  setSettings(false)
                  setPin({ make: true })
                }}
              >
                Set or change PIN
              </button>
              <button
                className="button soft"
                onClick={() => {
                  setSettings(false)
                  if (state.unlocked)
                    run(async () => {
                      await api('/account/lock', 'POST')
                      await refresh()
                      notify('Private notes locked.')
                    })
                  else pinGate()
                }}
              >
                {state.unlocked
                  ? 'Lock private notes now'
                  : 'Unlock private notes'}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {exportOpen && (
        <Dialog title="Export notes" onClose={() => setExportOpen(false)}>
          <form
            className="stack-form"
            onSubmit={(event) => {
              event.preventDefault()
              const fields = new FormData(event.target)
              run(() => selectExport(fields.get('format'), fields.get('note')))
            }}
          >
            <label>
              Notes
              <select name="note">
                <option value="">All accessible active notes</option>
                {active
                  .filter((item) => !item.hidden)
                  .map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.title}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Format
              <select name="format">
                <option value="pdf">Print as PDF</option>
                <option value="download-pdf">Save as PDF</option>
                <option value="xlsx">Excel workbook</option>
              </select>
            </label>
            <button className="button primary">Export</button>
          </form>
        </Dialog>
      )}
      <div className="print-area">
        <h1>Papertrail notes</h1>
        {printRows.map((item) => (
          <article key={item.id}>
            <h2>{item.title}</h2>
            <p>{item.body}</p>
            {item.details?.length > 0 && (
              <ul>
                {item.details.map((row, i) => (
                  <li key={i}>
                    {summarizeRow(row)}
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>
    </div>
  )
}

function CategoryForm({ category, onClose, onSave, onDelete, canLock }) {
  const [error, setError] = useState('')
  const [color, setColor] = useState(category.color)
  const [busy, setBusy] = useState(false)
  const commit = async (work) => {
    setError('')
    setBusy(true)
    try {
      await work()
      onClose()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={category.id ? 'Category settings' : 'New category'}
      onClose={onClose}
    >
      <form
        className="stack-form"
        onSubmit={(event) => {
          event.preventDefault()
          const data = new FormData(event.target)
          commit(() =>
            onSave({
              name: data.get('name'),
              color,
              ...(canLock && category.id ? { locked: data.has('locked') } : {}),
            }),
          )
        }}
      >
        <label>
          Name
          <input
            name="name"
            required
            maxLength={60}
            defaultValue={category.name}
          />
        </label>
        <fieldset>
          <legend>Color</legend>
          <div className="swatches">
            {colors.map((item) => (
              <button
                key={item}
                className={
                  'swatch tint-' + item + (item === color ? ' picked' : '')
                }
                type="button"
                aria-label={item}
                aria-pressed={item === color}
                onClick={() => setColor(item)}
              >
                {item === color && <Check size={17} />}
              </button>
            ))}
          </div>
        </fieldset>
        {category.id &&
          (canLock ? (
            <label className="check-label">
              <input
                name="locked"
                type="checkbox"
                defaultChecked={category.locked}
              />{' '}
              Lock category
            </label>
          ) : (
            <p className="muted">
              Unlock your PIN in Settings to change this category’s lock.
            </p>
          ))}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="section-line">
          <button className="button primary" disabled={busy}>
            Save category
          </button>
          {category.id && (
            <button
              className="button ghost danger"
              disabled={busy}
              type="button"
              onClick={() =>
                window.confirm('Remove this category and keep its notes?') &&
                commit(onDelete)
              }
            >
              Remove category
            </button>
          )}
        </div>
      </form>
    </Dialog>
  )
}

function TaskList({ tasks, edit, save, remove, openNote }) {
  if (!tasks.length)
    return (
      <div className="empty">
        <ClipboardList size={28} />
        <h2>No tasks yet</h2>
        <p>Add a task to make a plan for today.</p>
      </div>
    )
  return (
    <div className="task-groups">
      {[
        ['TODO', 'To Do'],
        ['IN_PROGRESS', 'In Progress'],
        ['COMPLETED', 'Completed'],
      ].map(([status, label]) => (
        <section key={status}>
          <h2>{label}</h2>
          {tasks
            .filter((item) => item.status === status)
            .map((item) => (
              <article className="task-card" key={item.id}>
                <div>
                  <input
                    aria-label={'Complete ' + item.title}
                    type="checkbox"
                    checked={status === 'COMPLETED'}
                    onChange={() =>
                      save({
                        ...item,
                        status: status === 'COMPLETED' ? 'TODO' : 'COMPLETED',
                      })
                    }
                  />
                  <button className="text-button" onClick={() => edit(item)}>
                    {item.title}
                  </button>
                </div>
                <p>
                  <span className={'priority ' + item.priority.toLowerCase()}>
                    {item.priority.toLowerCase()}
                  </span>
                  {item.due_on && <span>{item.due_on}</span>}
                </p>
                <div className="task-actions">
                  {item.note_id && (
                    <button
                      className="text-button"
                      onClick={() => openNote(item.note_id)}
                    >
                      Open linked note
                    </button>
                  )}
                  <button
                    className="icon danger"
                    aria-label={'Delete ' + item.title}
                    onClick={() => remove(item)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            ))}
          {!tasks.some((item) => item.status === status) && (
            <p className="muted">No tasks here.</p>
          )}
        </section>
      ))}
    </div>
  )
}
