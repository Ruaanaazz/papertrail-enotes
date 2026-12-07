export const colors = ['lavender', 'mint', 'peach', 'blue', 'rose', 'yellow']
export const layouts = {
  PLAIN: 'Plain note', CHECKLIST: 'Checklist', SHOPPING: 'Shopping list',
  TIMETABLE: 'Timetable', ANALYTICS: 'Analytics',
}

export function needsReview(note, now = Date.now()) {
  return !note.hidden && isInbox(note) && Boolean(note.review_at) && Date.parse(note.review_at) <= now
}

export function isInbox(note) {
  return note.state === 'ACTIVE' && note.category_id == null && note.quick
}

const normalize = text => String(text || '').trim().toLowerCase().replace(/\s+/g, ' ')

export function similarNote(draft, notes) {
  if (!['CHECKLIST', 'SHOPPING'].includes(draft.layout)) return undefined
  const title = normalize(draft.title)
  const items = new Set(draft.details.map(row => normalize(row.text)).filter(Boolean))
  return notes.find(note => !note.hidden && !note.locked && !note.category_locked && note.id !== draft.id &&
    note.state === 'ACTIVE' && note.layout === draft.layout &&
    ((title.length > 2 && title === normalize(note.title)) ||
      new Set(note.details.map(row => normalize(row.text)).filter(text => items.has(text))).size >= 2))
}

export function mergeRows(oldRows, newRows) {
  const result = [...oldRows]
  for (const row of newRows) {
    const name = normalize(row.text)
    if (!name) continue
    const existing = result.findIndex(item => normalize(item.text) === name)
    if (existing < 0) result.push(row)
    else result[existing] = { ...result[existing], ...Object.fromEntries(
      Object.entries(row).filter(([, value]) => value !== '' && value !== undefined)) }
  }
  return result.slice(0, 100)
}

export function localDate(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((value, index) => String(value).padStart(index === 0 ? 4 : 2, '0')).join('-')
}
