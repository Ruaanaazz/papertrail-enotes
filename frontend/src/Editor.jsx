import React, { useEffect, useRef, useState } from 'react'
import {
  Archive,
  Check,
  Copy,
  Download,
  Focus,
  History,
  Ellipsis,
  LockKeyhole,
  NotebookPen,
  Paperclip,
  Plus,
  Share2,
  Star,
  Trash2,
  Unlock,
  X,
} from 'lucide-react'
import { api } from './api'
import { layouts, mergeRows, similarNote } from './notes-model.mjs'

import Dialog from './Dialog'
import LayoutRows from './LayoutRows'

export function Editor({
  note,
  notes,
  categories,
  onClose,
  changed,
  onPin,
  onNotice,
  onTask,
}) {
  const [draft, setDraft] = useState({ ...note, details: note.details || [] })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState('')
  const [history, setHistory] = useState([])
  const [files, setFiles] = useState([])
  const [shares, setShares] = useState([])
  const [conflict, setConflict] = useState(false)
  const [merge, setMerge] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [focus, setFocus] = useState(false)
  const editCount = useRef(0)
  const running = useRef(false)
  const bodyRef = useRef(null)
  const shared = note.can_edit !== undefined
  const readOnly = shared && !note.can_edit
  const candidate = shared ? undefined : similarNote(draft, notes)
  const fields = (values) => {
    editCount.current++
    setDraft((current) => ({ ...current, ...values }))
    setDirty(true)
  }
  const run = async (work) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err.message)
      if (err.status === 409 && err.message.startsWith('A newer version'))
        setConflict(true)
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  const close = () => {
    if (
      !dirty ||
      window.confirm('Close this note and discard unsaved changes?')
    )
      onClose()
  }

  async function save(target = draft, discard = false, automatic = false) {
    const capturedEdit = editCount.current
    await run(async () => {
      const saved = await api(
        target.id ? '/notes/' + target.id : '/notes',
        target.id ? 'PUT' : 'POST',
        target,
      )
      const hasNewChanges = editCount.current !== capturedEdit
      if (!hasNewChanges) setDirty(false)
      setConflict(false)
      if (discard) setMerge(null)
      if (automatic || hasNewChanges) {
        setDraft((current) => ({
          ...current,
          id: saved.id,
          version: saved.version,
        }))
      }
      await changed()
      if (!automatic) {
        onNotice(
          discard
            ? 'Lists combined. The previous version is in History.'
            : 'Note saved.',
        )
        if (!hasNewChanges) onClose()
      }
    })
  }

  useEffect(() => {
    if (
      !draft.id ||
      !dirty ||
      busy ||
      conflict ||
      error ||
      readOnly ||
      candidate ||
      merge
    )
      return
    const timer = setTimeout(() => save(draft, false, true), 2000)
    return () => clearTimeout(timer)
  }, [draft, dirty, busy, conflict, error, readOnly, candidate, merge])

  const patch = (data) =>
    run(async () => {
      const result = await api('/notes/' + note.id, 'PATCH', data)
      setDraft((current) => ({
        ...current,
        version: result.version,
        category_id: result.category_id,
        state: result.state,
        pinned: result.pinned,
        favorite: result.favorite,
        locked: result.locked,
      }))
      await changed()
      if (data.state) onClose()
      else onNotice('Note updated.')
    })
  const showPanel = (name) =>
    run(async () => {
      if (panel === name) {
        setPanel('')
        return
      }
      if (name === 'history')
        setHistory(await api('/notes/' + note.id + '/history'))
      if (name === 'files') setFiles(await api('/notes/' + note.id + '/files'))
      if (name === 'share')
        setShares(await api('/notes/' + note.id + '/shares'))
      setPanel(name)
    })

  function saveFromKeyboard(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (!readOnly && !busy) save()
    }
  }

  return (
    <Dialog
      title={note.id ? (shared ? 'Shared note' : 'Edit note') : 'New note'}
      onClose={close}
      wide
      variant="note-dialog"
    >
      <form
        className="note-editor"
        onKeyDown={saveFromKeyboard}
        onSubmit={(event) => {
          event.preventDefault()
          if (!readOnly) save()
        }}
      >
        <div className="editor-meta">
          <span className={'editor-mark tint-' + draft.color}>
            <NotebookPen size={17} />
          </span>
          <label>
            Layout
            <select
              aria-label="Note layout"
              value={draft.layout}
              disabled={readOnly}
              onChange={(event) =>
                fields({ layout: event.target.value, details: [] })
              }
            >
              {Object.entries(layouts).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {!shared && (
            <label>
              Category
              <select
                aria-label="Move to category"
                value={draft.category_id ?? ''}
                disabled={busy}
                onChange={(event) => {
                  const value = Number(event.target.value) || null
                  note.id
                    ? patch({ category_id: value })
                    : fields({ category_id: value })
                }}
              >
                <option value="">No category</option>
                {categories
                  .filter(
                    (item) => !item.locked || item.name !== 'Locked category',
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <button
            className="icon editor-focus"
            aria-pressed={focus}
            aria-label={focus ? 'Exit focus mode' : 'Focus mode'}
            title={focus ? 'Exit focus mode' : 'Focus mode'}
            type="button"
            onClick={() => {
              setFocus(!focus)
              bodyRef.current?.focus()
            }}
          >
            <Focus size={18} />
          </button>
        </div>
        <div className="writing-sheet">
          <input
            className="editor-title"
            data-initial-focus={(!note.id && !readOnly) || undefined}
            aria-label="Note title"
            placeholder="Untitled note"
            maxLength={140}
            value={draft.title}
            disabled={readOnly}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                bodyRef.current?.focus()
              }
            }}
            onChange={(event) => fields({ title: event.target.value })}
          />
          <textarea
            ref={bodyRef}
            className="editor-body"
            aria-label="Note text"
            placeholder={
              draft.layout === 'PLAIN'
                ? 'Start writing here…'
                : 'A little context for this note…'
            }
            data-layout={draft.layout}
            maxLength={20000}
            value={draft.body}
            disabled={readOnly}
            onChange={(event) => fields({ body: event.target.value })}
          />
          <LayoutRows
            layout={draft.layout}
            rows={draft.details}
            readOnly={readOnly}
            onChange={(details) => fields({ details })}
          />
        </div>
        {candidate && !merge && (
          <div className="merge-box">
            <div>
              <b>Similar list found</b>
              <p>{candidate.title}</p>
            </div>
            <button
              type="button"
              className="button soft"
              onClick={() =>
                setMerge({
                  ...candidate,
                  body: [candidate.body, draft.body]
                    .filter(Boolean)
                    .join('\n\n'),
                  details: mergeRows(candidate.details, draft.details),
                })
              }
            >
              Review merge
            </button>
          </div>
        )}
        {merge && (
          <div className="merge-edit">
            <div className="section-line">
              <h3>Merge into {candidate?.title || merge.title}</h3>
              <button
                className="icon"
                aria-label="Close merge"
                type="button"
                onClick={() => setMerge(null)}
              >
                <X size={17} />
              </button>
            </div>
            <p>
              The current list stays in History. Review quantities and
              checkmarks before applying.
            </p>
            <textarea
              aria-label="Merged description"
              value={merge.body}
              onChange={(event) =>
                setMerge({ ...merge, body: event.target.value })
              }
            />
            <LayoutRows
              layout={merge.layout}
              rows={merge.details}
              onChange={(details) => setMerge({ ...merge, details })}
            />
            <button
              type="button"
              disabled={busy}
              className="button primary"
              onClick={() => save(merge, true)}
            >
              Apply merge
            </button>
          </div>
        )}
        {conflict && (
          <button
            className="button soft"
            type="button"
            onClick={() =>
              run(async () => {
                const latest = await api('/notes/' + note.id)
                setHistory([latest])
                setPanel('conflict')
              })
            }
          >
            Show latest saved version
          </button>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="editor-footer">
          <span className="editor-status">
            <span className={dirty ? 'status-dot pending' : 'status-dot'} />
            {readOnly
              ? 'View only'
              : busy
                ? 'Saving…'
                : dirty
                  ? 'Unsaved changes'
                  : draft.id
                    ? 'Saved'
                    : 'New note'}
          </span>
          {!readOnly && (
            <button className="button primary" disabled={busy} type="submit">
              <Check size={17} /> {busy ? 'Working…' : 'Save note'}
            </button>
          )}
        </div>
      </form>
      {!focus && note.id && (
        <div className="editor-tools" aria-label="Note actions">
          <button className="button ghost" onClick={() => showPanel('files')}>
            <Paperclip size={16} /> Files
          </button>
          {!shared && (
            <>
              <button
                className="button ghost"
                onClick={() => showPanel('history')}
              >
                <History size={16} /> History
              </button>
              {!draft.locked &&
                !draft.category_locked &&
                draft.state === 'ACTIVE' && (
                  <button
                    className="button ghost"
                    onClick={() => showPanel('share')}
                  >
                    <Share2 size={16} /> Share
                  </button>
                )}
              <details className="editor-more">
                <summary className="button ghost">
                  <Ellipsis size={16} /> More actions
                </summary>
                <div className="editor-more-items">
                  <button
                    className="button ghost"
                    onClick={() => patch({ favorite: !draft.favorite })}
                  >
                    <Star
                      size={16}
                      fill={draft.favorite ? 'currentColor' : 'none'}
                    />{' '}
                    {draft.favorite ? 'Favorited' : 'Favorite'}
                  </button>
                  <button
                    className="button ghost"
                    onClick={() => patch({ pinned: !draft.pinned })}
                  >
                    {draft.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  <button
                    className="button ghost"
                    onClick={() =>
                      draft.locked
                        ? patch({ locked: false })
                        : onPin(() => patch({ locked: true }))
                    }
                  >
                    {draft.locked ? (
                      <Unlock size={16} />
                    ) : (
                      <LockKeyhole size={16} />
                    )}{' '}
                    {draft.locked ? 'Remove lock' : 'Lock note'}
                  </button>
                  <button
                    className="button ghost"
                    onClick={() =>
                      run(async () => {
                        await api('/notes/' + note.id + '/copy', 'POST')
                        await changed()
                        onNotice('Note duplicated.')
                      })
                    }
                  >
                    <Copy size={16} /> Duplicate
                  </button>
                  <button
                    className="button ghost"
                    onClick={() =>
                      !dirty
                        ? patch({
                            state:
                              draft.state === 'ACTIVE' ? 'ARCHIVE' : 'ACTIVE',
                          })
                        : setError('Save the note before moving it.')
                    }
                  >
                    <Archive size={16} />{' '}
                    {draft.state === 'ACTIVE' ? 'Archive' : 'Restore'}
                  </button>
                  {draft.state === 'TRASH' ? (
                    <button
                      className="button ghost danger"
                      onClick={() =>
                        window.confirm('Permanently delete this note?') &&
                        run(async () => {
                          await api('/notes/' + note.id, 'DELETE')
                          await changed()
                          onClose()
                        })
                      }
                    >
                      <Trash2 size={16} /> Delete forever
                    </button>
                  ) : (
                    <button
                      className="button ghost danger"
                      onClick={() =>
                        !dirty
                          ? patch({ state: 'TRASH' })
                          : setError('Save the note before moving it.')
                      }
                    >
                      <Trash2 size={16} /> Trash
                    </button>
                  )}
                </div>
              </details>
            </>
          )}
        </div>
      )}
      {!focus && panel === 'conflict' && history[0] && (
        <div className="subpanel">
          <h3>Latest saved version</h3>
          <b>{history[0].title}</b>
          <p className="prewrap">{history[0].body}</p>
          <LayoutRows
            layout={history[0].layout}
            rows={history[0].details}
            readOnly
          />
          <button
            className="button soft"
            onClick={() => {
              setDraft({ ...draft, version: history[0].version })
              setConflict(false)
              setPanel('')
              setError(
                'Review your draft, then save to replace the latest version.',
              )
            }}
          >
            Keep editing my draft
          </button>
        </div>
      )}
      {!focus && panel === 'history' && (
        <div className="subpanel">
          <h3>Previous versions</h3>
          {history.length === 0 && <p>No older versions yet.</p>}
          {history.map((item) => (
            <details key={item.version}>
              <summary>
                Version {item.version} · {item.title}
              </summary>
              <p className="prewrap">{item.body}</p>
              <LayoutRows layout={item.layout} rows={item.details} readOnly />
              <button
                className="button soft"
                onClick={() => {
                  fields({
                    title: item.title,
                    body: item.body,
                    layout: item.layout,
                    details: item.details,
                  })
                  setPanel('')
                }}
              >
                Load into editor
              </button>
            </details>
          ))}
        </div>
      )}
      {!focus && panel === 'files' && (
        <div className="subpanel">
          <h3>Attachments</h3>
          <p className="muted">PDF, PNG or JPEG · 2 MB per file · 10 MB per account</p>
          {!shared && (
            <label className="button soft file-button">
              <Paperclip size={16} /> Add PDF or image
              <input
                aria-label="Add attachment"
                type="file"
                accept=".pdf,.png,.jpeg,.jpg"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files[0]
                  if (!file) return
                  event.target.value = ''
                  const body = new FormData()
                  body.append('file', file)
                  run(async () => {
                    if (file.size > 2_000_000) throw new Error('Choose an attachment up to 2 MB.')
                    await api('/notes/' + note.id + '/files', 'POST', body)
                    setFiles(await api('/notes/' + note.id + '/files'))
                    await changed()
                  })
                }}
              />
            </label>
          )}
          {files.length === 0 && <p>No attachments yet.</p>}
          {files.map((file) => (
            <div className="file-line" key={file.id}>
              <a
                href={'/api/notes/' + note.id + '/files/' + file.id}
                target="_blank"
                rel="noreferrer"
              >
                <Download size={15} /> {file.name}
              </a>
              {!shared && (
                <button
                  className="icon danger"
                  aria-label={'Remove ' + file.name}
                  onClick={() =>
                    run(async () => {
                      await api(
                        '/notes/' + note.id + '/files/' + file.id,
                        'DELETE',
                      )
                      setFiles(await api('/notes/' + note.id + '/files'))
                      await changed()
                    })
                  }
                >
                  <X size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {!focus && panel === 'share' && (
        <div className="subpanel">
          <h3>Invite by account email</h3>
          <p>They can accept from Shared with me after signing in.</p>
          <form
            className="inline-form"
            onSubmit={(event) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              run(async () => {
                await api('/notes/' + note.id + '/shares', 'POST', {
                  email: data.get('email'),
                  can_edit: data.get('access') === 'edit',
                })
                setShares(await api('/notes/' + note.id + '/shares'))
              })
            }}
          >
            <input
              aria-label="Invite email"
              name="email"
              type="email"
              placeholder="friend@example.com"
              required
            />
            <select aria-label="Share permission" name="access">
              <option value="view">Can view</option>
              <option value="edit">Can edit</option>
            </select>
            <button className="button primary" disabled={busy}>
              Invite
            </button>
          </form>
          {shares.map((item) => (
            <div className="file-line" key={item.email}>
              <span>
                {item.email} · {item.can_edit ? 'Can edit' : 'Can view'}
                {!item.accepted ? ' · Pending' : ''}
              </span>
              <button
                className="button ghost danger"
                onClick={() =>
                  run(async () => {
                    await api('/notes/' + note.id + '/shares', 'DELETE', {
                      email: item.email,
                    })
                    setShares(await api('/notes/' + note.id + '/shares'))
                  })
                }
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
      {!focus &&
        note.id &&
        !note.locked &&
        !note.category_locked &&
        !draft.locked && (
          <div className="editor-tools">
            <button
              className="button ghost"
              onClick={() => {
                const body = bodyRef.current
                const selected = body?.value
                  .slice(body.selectionStart, body.selectionEnd)
                  .trim()
                const item = draft.details.find(
                  (row) => row.text?.trim() && !row.done,
                )?.text
                onTask({
                  title: (selected || item || draft.title).slice(0, 180),
                  note_id: note.id,
                })
              }}
            >
              <Plus size={16} /> Create linked task
            </button>
          </div>
        )}
    </Dialog>
  )
}
