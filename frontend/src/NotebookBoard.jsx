import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Folder,
  ImagePlus,
  Link2,
  List,
  Move,
  NotebookPen,
  Plus,
  X,
} from 'lucide-react'
import { api } from './api'
import { layouts } from './notes-model.mjs'
import './board.css'

const empty = { positions: [], images: [], links: [] }
const bound = (value, max) => Math.max(0, Math.min(max, Math.round(value)))
const defaultPosition = (index) => ({
  x: 18 + (index % 3) * 300,
  y: 18 + Math.floor(index / 3) * 190,
})

export default function NotebookBoard({
  notebook,
  categories,
  notes,
  unlocked,
  revision,
  onBack,
  onNote,
  onNew,
  onNotebook,
  onChanged,
}) {
  const path = '/notebooks/' + notebook.id + '/board'
  const [data, setData] = useState(empty)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [target, setTarget] = useState('')
  const [movement, setMovement] = useState(null)
  const [mode, setMode] = useState('board')
  const active = useRef(null)
  const upload = useRef(null)
  const viewport = useRef(null)
  const mounted = useRef(true)
  const usable = !notebook.locked || unlocked
  const visible = notes.filter(
    (note) =>
      !note.hidden &&
      note.category_id === notebook.id &&
      note.state === 'ACTIVE',
  )
  const lockedCount = notes.filter(
    (note) =>
      note.hidden &&
      note.category_id === notebook.id &&
      note.state === 'ACTIVE',
  ).length

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    let current = true
    setLoaded(false)
    setData(empty)
    if (usable)
      api(path)
        .then((result) => {
          if (current) {
            setData(result)
            setLoaded(true)
          }
        })
        .catch((err) => {
          if (current) setError(err.message)
        })
    return () => {
      current = false
    }
  }, [path, usable, unlocked, revision])

  async function run(work) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      await work()
    } catch (err) {
      if (mounted.current) setError(err.message)
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  function position(note, index) {
    if (movement?.id === note.id) return movement
    return (
      data.positions.find((item) => item.note_id === note.id) ||
      defaultPosition(index)
    )
  }

  function savePosition(noteId, next) {
    return run(async () => {
      await api(path + '/positions/' + noteId, 'PUT', next)
      if (mounted.current)
        setData((current) => ({
          ...current,
          positions: [
            ...current.positions.filter((item) => item.note_id !== noteId),
            { note_id: noteId, ...next },
          ],
        }))
    }).finally(() => {
      if (mounted.current) setMovement(null)
    })
  }

  function startDrag(event, note, index) {
    if (!loaded || pending || event.button !== 0) return
    const origin = position(note, index)
    event.currentTarget.setPointerCapture(event.pointerId)
    active.current = {
      id: note.id,
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin,
      next: origin,
    }
  }

  function drag(event) {
    const item = active.current
    if (!item || item.pointer !== event.pointerId) return
    const maxY = Math.min(
      20000,
      Math.max(0, (viewport.current?.scrollHeight || 460) - 145),
    )
    item.next = {
      x: bound(item.origin.x + event.clientX - item.startX, 700),
      y: bound(item.origin.y + event.clientY - item.startY, maxY),
    }
    setMovement({ id: item.id, ...item.next })
  }

  function stopDrag(event, cancel = false) {
    const item = active.current
    if (!item || item.pointer !== event.pointerId) return
    active.current = null
    if (cancel || item.next === item.origin) {
      setMovement(null)
      return
    }
    savePosition(item.id, item.next)
  }

  function keyMove(event, note, index) {
    const offsets = {
      ArrowLeft: [-25, 0],
      ArrowRight: [25, 0],
      ArrowUp: [0, -25],
      ArrowDown: [0, 25],
    }
    const shift = offsets[event.key]
    if (!shift || pending || !loaded) return
    event.preventDefault()
    const old = position(note, index)
    const next = {
      x: bound(old.x + shift[0], 700),
      y: bound(old.y + shift[1], 20000),
    }
    setMovement({ id: note.id, ...next })
    savePosition(note.id, next)
  }

  function addScreenshot(file) {
    if (!file || !loaded) return
    if (
      !['image/png', 'image/jpeg'].includes(file.type) ||
      file.size > 2_000_000
    ) {
      setError('Choose a PNG or JPEG screenshot up to 2 MB.')
      return
    }
    return run(async () => {
      const form = new FormData()
      form.set('file', file)
      await api(path + '/screenshots', 'POST', form)
      await onChanged()
      if (mounted.current) setData(await api(path))
    })
  }

  function link(id, method) {
    return run(async () => {
      await api(path + '/links/' + id, method)
      if (mounted.current) {
        setData(await api(path))
        setTarget('')
      }
    })
  }

  function toggle(note, index) {
    return run(async () => {
      const details = note.details.map((item, i) =>
        i === index ? { ...item, done: !item.done } : item,
      )
      try {
        await api('/notes/' + note.id, 'PUT', { ...note, details })
      } finally {
        await onChanged()
      }
    })
  }

  const links = data.links.filter((link) =>
    categories.some(
      (item) => item.id === link.id && (!item.locked || unlocked),
    ),
  )
  const available = categories.filter(
    (item) =>
      item.id !== notebook.id &&
      (!item.locked || unlocked) &&
      !links.some((link) => link.id === item.id),
  )
  const height = Math.max(
    430,
    ...visible.map((note, index) => position(note, index).y + 205),
  )
  return (
    <section className="notebook-board">
      <header className="page-heading">
        <div>
          <button className="text-button" onClick={onBack}>
            <ArrowLeft size={16} /> Notebook
          </button>
          <h1>{notebook.name} board</h1>
        </div>
        {usable && (
          <div className="page-actions board-actions">
            <button
              className="button ghost"
              onClick={() => setMode(mode === 'board' ? 'list' : 'board')}
            >
              <List size={17} />{' '}
              {mode === 'board' ? 'List view' : 'Canvas view'}
            </button>
            <button
              className="button soft"
              disabled={pending || !loaded}
              onClick={() => upload.current.click()}
            >
              <ImagePlus size={17} /> Add screenshot
            </button>
            <button
              className="button primary"
              disabled={!loaded}
              onClick={onNew}
            >
              <Plus size={17} /> Add note
            </button>
            <input
              ref={upload}
              hidden
              type="file"
              accept="image/png,image/jpeg"
              aria-label="Choose screenshot"
              onChange={(event) => {
                addScreenshot(event.target.files[0])
                event.target.value = ''
              }}
            />
          </div>
        )}
      </header>
      {!usable ? (
        <p>Unlock the notebook to open its board.</p>
      ) : (
        <>
          <div className="linked-notebooks">
            <strong>
              <Link2 size={16} /> Linked notebooks
            </strong>
            {links.map((item) => (
              <span
                className={'linked-notebook tint-' + item.color}
                key={item.id}
              >
                <button type="button" onClick={() => onNotebook(item.id)}>
                  <Folder size={15} /> {item.name} <ArrowUpRight size={13} />
                </button>
                <button
                  type="button"
                  disabled={pending}
                  aria-label={'Unlink ' + item.name}
                  onClick={() => link(item.id, 'DELETE')}
                >
                  <X size={14} />
                </button>
              </span>
            ))}
            {available.length > 0 && (
              <div className="add-link">
                <select
                  aria-label="Notebook to link"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                >
                  <option value="">Choose a notebook</option>
                  {available.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <button
                  className="button soft"
                  disabled={!target || pending || !loaded}
                  onClick={() => link(target, 'PUT')}
                >
                  Link notebook
                </button>
              </div>
            )}
          </div>
          {error && (
            <p role="alert" className="board-error">
              {error}
            </p>
          )}
          {!loaded && !error && <p role="status">Opening board…</p>}
          {lockedCount > 0 && (
            <p className="board-hint">
              Unlock private notes in Settings to show them on the board.
            </p>
          )}
          {loaded && (
            <div className="board-scroll">
              <div
                ref={viewport}
                tabIndex={0}
                aria-label="Notebook canvas"
                className={
                  'notebook-canvas ' + (mode === 'list' ? 'canvas-list' : '')
                }
                style={mode === 'board' ? { minHeight: height } : undefined}
                onDragOver={(event) => {
                  if (event.dataTransfer.types.includes('Files'))
                    event.preventDefault()
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  addScreenshot(event.dataTransfer.files[0])
                }}
                onPaste={(event) => {
                  if (event.clipboardData.files.length) {
                    event.preventDefault()
                    addScreenshot(event.clipboardData.files[0])
                  }
                }}
              >
                {!visible.length && (
                  <p className="board-empty">
                    Add a note or drop a screenshot to start this board.
                  </p>
                )}
                {visible.map((note, index) => {
                  const point = position(note, index)
                  const image = data.images.find(
                    (item) => item.note_id === note.id,
                  )
                  const checklist = ['CHECKLIST', 'SHOPPING'].includes(
                    note.layout,
                  )
                  return (
                    <article
                      className={'board-card tint-' + note.color}
                      key={note.id}
                      data-board-note={note.id}
                      style={
                        mode === 'board'
                          ? {
                              left: point.x,
                              top: point.y,
                              zIndex: movement?.id === note.id ? 2 : 1,
                            }
                          : undefined
                      }
                    >
                      <header>
                        <span>
                          {image ? 'Screenshot' : layouts[note.layout]}
                        </span>
                        <div>
                          {mode === 'board' && (
                            <button
                              type="button"
                              className="icon board-grip"
                              aria-label={'Move ' + note.title}
                              onPointerDown={(event) =>
                                startDrag(event, note, index)
                              }
                              onPointerMove={drag}
                              onPointerUp={(event) => stopDrag(event)}
                              onPointerCancel={(event) => stopDrag(event, true)}
                              onKeyDown={(event) => keyMove(event, note, index)}
                            >
                              <Move size={16} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon"
                            aria-label={'Open ' + note.title}
                            onClick={() => onNote(note)}
                          >
                            <ArrowUpRight size={17} />
                          </button>
                        </div>
                      </header>
                      <h2>{note.title}</h2>
                      {image && (
                        <img
                          src={
                            '/api/notes/' + note.id + '/files/' + image.file_id
                          }
                          alt={note.title}
                        />
                      )}
                      {checklist ? (
                        <div className="board-checks">
                          {(note.details || []).slice(0, 3).map((item, i) => (
                            <label key={i}>
                              <input
                                type="checkbox"
                                checked={!!item.done}
                                disabled={pending}
                                onChange={() => toggle(note, i)}
                              />
                              <span>{item.text || 'Untitled item'}</span>
                            </label>
                          ))}
                          {note.details?.length > 3 && (
                            <button
                              className="text-button"
                              onClick={() => onNote(note)}
                            >
                              Open full checklist
                            </button>
                          )}
                          {note.details?.length > 0 && (
                            <div className="check-progress">
                              <Check size={13} />{' '}
                              {note.details.filter((item) => item.done).length}{' '}
                              of {note.details.length}
                            </div>
                          )}
                        </div>
                      ) : (
                        <p>{note.body}</p>
                      )}
                    </article>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}
      <footer className="board-credit">
        Made by <strong>ruaanaaz</strong>
      </footer>
    </section>
  )
}
