import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Download,
  NotebookPen,
  Hand,
  Network,
  Pencil,
  Plus,
  Save,
  Trash2,
  Undo2,
} from 'lucide-react'
import { api } from './api'
import { saveDownload } from './note-export'
import './brainstorm.css'

const WIDTH = 1000,
  HEIGHT = 620,
  BOX_W = 168,
  BOX_H = 72
const palette = {
  lavender: '#754ec4',
  mint: '#237d65',
  yellow: '#a4611a',
  rose: '#b84471',
  blue: '#3d68ac',
}
const empty = { revision: 0, boxes: [], arrows: [], strokes: [] }
const clamp = (value, max) => Math.min(max, Math.max(0, Math.round(value)))

function paint(canvas, sheet, pending) {
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, WIDTH, HEIGHT)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const stroke of pending ? [...sheet.strokes, pending] : sheet.strokes) {
    const [first, ...rest] = stroke.points
    ctx.strokeStyle = palette[stroke.color]
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(first.x, first.y)
    for (const point of rest) ctx.lineTo(point.x, point.y)
    if (!rest.length) ctx.lineTo(first.x + 0.1, first.y)
    ctx.stroke()
  }
  const boxes = new Map(sheet.boxes.map(box => [box.id, box]))
  for (const { from, to } of sheet.arrows) {
    const first = boxes.get(from)
    const last = boxes.get(to)
    if (!first || !last) continue
    const dx = last.x - first.x,
      dy = last.y - first.y
    if (!dx && !dy) continue
    const scale = Math.max(
      Math.abs(dx) / (BOX_W / 2 + 3),
      Math.abs(dy) / (BOX_H / 2 + 3),
    )
    const start = {
      x: first.x + BOX_W / 2 + dx / scale,
      y: first.y + BOX_H / 2 + dy / scale,
    }
    const end = {
      x: last.x + BOX_W / 2 - dx / scale,
      y: last.y + BOX_H / 2 - dy / scale,
    }
    const angle = Math.atan2(end.y - start.y, end.x - start.x)
    ctx.strokeStyle = '#855ac7'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.lineTo(end.x, end.y)
    ctx.lineTo(
      end.x - 12 * Math.cos(angle - 0.5),
      end.y - 12 * Math.sin(angle - 0.5),
    )
    ctx.moveTo(end.x, end.y)
    ctx.lineTo(
      end.x - 12 * Math.cos(angle + 0.5),
      end.y - 12 * Math.sin(angle + 0.5),
    )
    ctx.stroke()
  }
}

function noteBody(sheet) {
  const boxes = [...sheet.boxes].sort((a, b) => a.y - b.y || a.x - b.x)
  const numbers = new Map(boxes.map((box, index) => [box.id, index + 1]))
  return [
    boxes.length && 'Ideas\n' + boxes.map(box => numbers.get(box.id) + '. ' + (box.text.trim() || 'Untitled box')).join('\n'),
    sheet.arrows.length && 'Connections (idea numbers)\n' + sheet.arrows.map(({ from, to }) => numbers.get(from) + ' → ' + numbers.get(to)).join('\n'),
    sheet.strokes.length && 'Doodles are included in the PNG export from Brainstorm.',
  ].filter(Boolean).join('\n\n')
}

function boardImage(sheet) {
  const image = document.createElement('canvas')
  image.width = WIDTH
  image.height = HEIGHT
  paint(image, sheet)
  const ctx = image.getContext('2d')
  ctx.font = '600 14px system-ui'
  ctx.textBaseline = 'top'
  for (const box of sheet.boxes) {
    ctx.beginPath()
    ctx.roundRect(box.x, box.y, BOX_W, BOX_H, 10)
    ctx.fillStyle = palette[box.color]
    ctx.fill()
    ctx.save()
    ctx.clip()
    ctx.fillStyle = '#fff'
    const lines = []
    let line = ''
    for (const char of box.text.trim() || 'Untitled box') {
      if (ctx.measureText(line + char).width > BOX_W - 20) {
        lines.push(line.trim())
        line = ''
      }
      line += char
    }
    lines.push(line.trim())
    if (lines.length > 3) lines[2] = lines[2].slice(0, -2) + '…'
    lines.slice(0, 3).forEach((text, index) => ctx.fillText(text, box.x + 10, box.y + 9 + index * 18, BOX_W - 20))
    ctx.restore()
  }
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = '#faf8f3'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  return new Promise((resolve, reject) => image.toBlob(blob => {
    if (blob) resolve(blob)
    else reject(new Error('Could not create the board image.'))
  }, 'image/png'))
}

export default function Brainstorm({ onDirty, onCreateNote }) {
  const [sheet, setSheet] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [tool, setTool] = useState('move')
  const [color, setColor] = useState('lavender')
  const [selected, setSelected] = useState(null)
  const [source, setSource] = useState(null)
  const [ink, setInk] = useState(null)
  const canvas = useRef(null)
  const surface = useRef(null)
  const action = useRef(null)
  const current = useRef(true)
  const box = sheet?.boxes.find((item) => item.id === selected)

  async function load() {
    try {
      const data = await api('/brainstorm')
      if (current.current) {
        setSheet(data)
        setDirty(false)
        setError('')
        setSelected(null)
        setSource(null)
      }
    } catch (err) {
      if (current.current) setError(err.message)
    }
  }
  useEffect(() => {
    onDirty(dirty)
    return () => onDirty(false)
  }, [dirty, onDirty])
  useEffect(() => {
    current.current = true
    load()
    return () => {
      current.current = false
    }
  }, [])
  useEffect(() => {
    if (canvas.current && sheet) paint(canvas.current, sheet, ink)
  }, [sheet, ink])
  useEffect(() => {
    if (!dirty) return
    const warn = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function change(update) {
    if (busy) return
    setSheet(update)
    setDirty(true)
    setError('')
  }

  async function save() {
    if (!sheet || !dirty || busy) return
    setBusy(true)
    setError('')
    try {
      const data = await api('/brainstorm', 'PUT', sheet)
      if (current.current) {
        setSheet(data)
        setDirty(false)
      }
    } catch (err) {
      if (current.current) setError(err.message)
    } finally {
      if (current.current) setBusy(false)
    }
  }

  async function exportBoard() {
    setExporting(true)
    setError('')
    try {
      saveDownload(await boardImage(sheet), 'papertrail-brainstorm.png')
    } catch (err) {
      if (current.current) setError(err.message)
    } finally {
      if (current.current) setExporting(false)
    }
  }

  function addBox() {
    if (sheet.boxes.length >= 80) {
      setError('This board already has 80 boxes.')
      return
    }
    const n = sheet.boxes.length,
      id = crypto.randomUUID()
    change((data) => ({
      ...data,
      boxes: [
        ...data.boxes,
        {
          id,
          text: 'New idea',
          color,
          x: 24 + (n % 5) * 178,
          y: 28 + Math.floor((n % 25) / 5) * 101,
        },
      ],
    }))
    setSelected(id)
    setSource(null)
    setTool('move')
  }

  function updateBox(id, values) {
    change((data) => ({
      ...data,
      boxes: data.boxes.map((item) =>
        item.id === id ? { ...item, ...values } : item,
      ),
    }))
  }

  function chooseBox(id) {
    setSelected(id)
    if (tool !== 'connect' || busy) return
    if (!source) {
      setSource(id)
      return
    }
    if (
      source !== id &&
      !sheet.arrows.some((arrow) => arrow.from === source && arrow.to === id)
    ) {
      if (sheet.arrows.length >= 160) {
        setError('This board already has 160 arrows.')
        return
      }
      change((data) => ({
        ...data,
        arrows: [...data.arrows, { from: source, to: id }],
      }))
    }
    setSource(null)
  }

  function point(event) {
    const rect = surface.current.getBoundingClientRect()
    return {
      x: clamp(event.clientX - rect.left, WIDTH),
      y: clamp(event.clientY - rect.top, HEIGHT),
    }
  }
  function startInk(event) {
    if (tool !== 'draw' || busy || event.button !== 0) return
    if (sheet.strokes.length >= 160) {
      setError('Remove a stroke before drawing another.')
      return
    }
    const stroke = { color, points: [point(event)] }
    action.current = {
      pointer: event.pointerId,
      stroke,
      limit: Math.min(
        800,
        20000 -
          sheet.strokes.reduce((sum, item) => sum + item.points.length, 0),
      ),
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    setInk(stroke)
  }
  function startBox(event, item) {
    if (tool !== 'move' || busy || event.button !== 0) return
    action.current = {
      pointer: event.pointerId,
      box: item,
      start: point(event),
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event) {
    const active = action.current
    if (!active || active.pointer !== event.pointerId) return
    const next = point(event)
    if (active.box) {
      const { box, start } = active
      updateBox(box.id, {
        x: clamp(box.x + next.x - start.x, WIDTH - BOX_W),
        y: clamp(box.y + next.y - start.y, HEIGHT - BOX_H),
      })
    } else if (active.stroke.points.length < active.limit) {
      active.stroke = {
        ...active.stroke,
        points: [...active.stroke.points, next],
      }
      setInk(active.stroke)
    }
  }
  function end(event, cancel = false) {
    const active = action.current
    if (!active || active.pointer !== event.pointerId) return
    action.current = null
    if (active.stroke) {
      if (!cancel && active.limit > 0)
        change((data) => ({
          ...data,
          strokes: [...data.strokes, active.stroke],
        }))
      if (active.limit <= 0)
        setError(
          'The drawing limit has been reached. Undo a stroke to continue.',
        )
      setInk(null)
    }
  }

  if (!sheet)
    return (
      <section>
        <h1>Brainstorm</h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={load}>Retry</button>
          </>
        ) : (
          <p role="status">Opening Brainstorm…</p>
        )}
      </section>
    )
  return (
    <section className="brainstorm">
      <header className="page-heading">
        <div>
          <h1>Brainstorm</h1>
          <p>Sketch an idea or turn it into a flowchart.</p>
        </div>
        <div className="page-actions">
          <button className="button ghost" disabled={busy || (!sheet.boxes.length && !sheet.strokes.length)}
            onClick={() => onCreateNote(noteBody(sheet))}><NotebookPen size={17}/> Turn into note</button>
          <button className="button ghost" disabled={exporting || busy || (!sheet.boxes.length && !sheet.strokes.length)}
            onClick={exportBoard}><Download size={17}/> {exporting ? 'Exporting…' : 'Export PNG'}</button>
          <button className="button primary" disabled={!dirty || busy} onClick={save}>
            <Save size={17} /> {busy ? 'Saving…' : 'Save board'}
          </button>
        </div>
      </header>
      <div className="brain-toolbar" aria-label="Brainstorm tools">
        <button className="button soft" disabled={busy} onClick={addBox}>
          <Plus size={17} /> Add box
        </button>
        {[
          ['move', 'Move', Hand],
          ['connect', 'Connect', Network],
          ['draw', 'Doodle', Pencil],
        ].map(([id, label, Icon]) => (
          <button
            key={id}
            className={'button ' + (tool === id ? 'soft' : 'ghost')}
            aria-pressed={tool === id}
            onClick={() => {
              setTool(id)
              setSource(null)
            }}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
        <label>
          Color{' '}
          <select
            aria-label="Brainstorm color"
            value={color}
            onChange={(event) => {
              setColor(event.target.value)
              if (box && tool !== 'draw')
                updateBox(box.id, { color: event.target.value })
            }}
          >
            {Object.keys(palette).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <button
          className="button ghost"
          disabled={!sheet.strokes.length || busy}
          onClick={() =>
            change((data) => ({ ...data, strokes: data.strokes.slice(0, -1) }))
          }
        >
          <Undo2 size={16} /> Undo stroke
        </button>
      </div>
      <div className="brain-status">
        <p>
          {tool === 'connect'
            ? source
              ? 'Choose the destination box.'
              : 'Choose a starting box, then a destination.'
            : tool === 'draw'
              ? 'Draw on the board with a mouse or touch.'
              : 'Drag boxes or move them with the arrow keys.'}
        </p>
        <span role="status">
          {dirty ? 'Unsaved changes' : sheet.revision ? 'Board saved' : ''}
        </span>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
          {/another tab/.test(error) && (
            <button
              className="button ghost"
              onClick={() => {
                if (window.confirm('Discard this tab’s changes?')) load()
              }}
            >
              Reload board
            </button>
          )}
        </p>
      )}
      {box && (
        <div className="brain-inspector">
          <label>
            Box text{' '}
            <input
              aria-label="Box text"
              maxLength={180}
              disabled={busy}
              value={box.text}
              onChange={(event) =>
                updateBox(box.id, { text: event.target.value })
              }
            />
          </label>
          <button
            className="button ghost danger"
            disabled={busy}
            onClick={() => {
              change((data) => ({
                ...data,
                boxes: data.boxes.filter((item) => item.id !== box.id),
                arrows: data.arrows.filter(
                  (arrow) => arrow.from !== box.id && arrow.to !== box.id,
                ),
              }))
              setSelected(null)
              setSource(null)
            }}
          >
            <Trash2 size={16} /> Delete box
          </button>
          {sheet.arrows.some(
            (arrow) => arrow.from === box.id || arrow.to === box.id,
          ) && (
            <button
              className="button ghost"
              disabled={busy}
              onClick={() =>
                change((data) => ({
                  ...data,
                  arrows: data.arrows.filter(
                    (arrow) => arrow.from !== box.id && arrow.to !== box.id,
                  ),
                }))
              }
            >
              Remove connected arrows
            </button>
          )}
        </div>
      )}
      <div className="brain-scroll">
        <div
          ref={surface}
          className={'brain-surface ' + (tool === 'draw' ? 'drawing' : '')}
          style={{ width: WIDTH, height: HEIGHT }}
          onPointerDown={startInk}
          onPointerMove={move}
          onPointerUp={(event) => end(event)}
          onPointerCancel={(event) => end(event, true)}
        >
          <canvas
            ref={canvas}
            width={WIDTH}
            height={HEIGHT}
            aria-hidden="true"
          />
          {sheet.boxes.map((item) => (
            <button
              key={item.id}
              type="button"
              className={'brain-box tint-' + item.color}
              aria-pressed={selected === item.id}
              data-source={source === item.id}
              style={{ left: item.x, top: item.y, width: BOX_W, height: BOX_H }}
              onPointerDown={(event) => {
                if (tool !== 'draw') event.stopPropagation()
                startBox(event, item)
              }}
              onClick={() => chooseBox(item.id)}
              onKeyDown={(event) => {
                const shift = {
                  ArrowLeft: [-12, 0],
                  ArrowRight: [12, 0],
                  ArrowUp: [0, -12],
                  ArrowDown: [0, 12],
                }[event.key]
                if (!shift || tool !== 'move') return
                event.preventDefault()
                updateBox(item.id, {
                  x: clamp(item.x + shift[0], WIDTH - BOX_W),
                  y: clamp(item.y + shift[1], HEIGHT - BOX_H),
                })
              }}
            >
              {item.text || 'Untitled box'}
              {source === item.id && <ArrowUpRight size={15} />}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
