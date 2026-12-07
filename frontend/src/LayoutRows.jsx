import React, { useRef } from 'react'
import { Plus, X } from 'lucide-react'

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const initialRows = {
  CHECKLIST: { text: '', done: false },
  SHOPPING: { text: '', quantity: '', price: '', must: false, done: false },
  TIMETABLE: { text: '', day: 'Mon', start: '', end: '', location: '' },
  ANALYTICS: { text: '', value: '' },
}

export default function LayoutRows({
  layout,
  rows,
  onChange,
  readOnly = false,
}) {
  const group = useRef(null)
  if (layout === 'PLAIN') return null
  const addRow = () => {
    if (rows.length >= 100) return
    onChange([...rows, { ...initialRows[layout] }])
    requestAnimationFrame(() =>
      Array.from(group.current?.querySelectorAll('input[data-row-title]') ?? [])
        .at(-1)
        ?.focus(),
    )
  }
  const update = (index, key, value) =>
    onChange(
      rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    )
  const field = (row, i, key, label, type = 'text') => (
    <input
      aria-label={label}
      placeholder={label}
      type={type}
      data-row-title={key === 'text' ? true : undefined}
      value={row[key] ?? ''}
      onKeyDown={(event) => {
        if (
          key !== 'text' ||
          event.key !== 'Enter' ||
          event.ctrlKey ||
          event.metaKey ||
          readOnly
        )
          return
        event.preventDefault()
        if (i === rows.length - 1 && row.text?.trim()) addRow()
        else
          group.current
            ?.querySelectorAll('input[data-row-title]')
            [i + 1]?.focus()
      }}
      disabled={readOnly}
      maxLength={300}
      onChange={(event) => update(i, key, event.target.value)}
    />
  )
  const order = rows.map((_, index) => index)
  const numbers = rows.map((row) => Number(row.value) || 0)
  const max = Math.max(1, ...numbers.map(Math.abs))
  return (
    <div className="layout-area" ref={group}>
      {layout === 'TIMETABLE' && rows.length > 0 && (
        <div className="week-grid" aria-label="Weekly timetable">
          {days.map((day) => (
            <div key={day}>
              <b>{day}</b>
              {rows
                .filter((row) => row.day === day && row.text)
                .sort((a, b) => (a.start || '').localeCompare(b.start || ''))
                .map((row, i) => (
                  <div className="week-slot" key={i}>
                    <span>
                      {[row.start, row.end].filter(Boolean).join('–')}
                    </span>
                    <strong>{row.text}</strong>
                    <span>{row.location}</span>
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}
      {layout === 'ANALYTICS' && rows.length > 0 && (
        <div className="chart">
          {rows.map(
            (row, i) =>
              row.text && (
                <div className="chart-line" key={i}>
                  <span>{row.text}</span>
                  <span className="bar-track">
                    <i
                      style={{
                        width: (100 * Math.abs(numbers[i])) / max + '%',
                      }}
                    />
                  </span>
                  <b>{row.value}</b>
                </div>
              ),
          )}
          <small>
            Total:{' '}
            {Number(numbers.reduce((sum, value) => sum + value, 0).toFixed(3))}
          </small>
        </div>
      )}
      {layout === 'SHOPPING' && rows.some((row) => row.must && !row.done) && (
        <div className="must-buy">
          <strong>Must buy</strong>
          <span>
            {rows
              .filter((row) => row.must && !row.done)
              .map((row) => row.text || 'Untitled item')
              .join(' · ')}
          </span>
        </div>
      )}
      {order.map((i) => {
        const row = rows[i]
        return (
          <div
            className={
              'layout-row ' + (layout === 'TIMETABLE' ? 'timetable-row' : '')
            }
            key={i}
          >
            {['CHECKLIST', 'SHOPPING'].includes(layout) && (
              <input
                type="checkbox"
                aria-label={'Complete item ' + (i + 1)}
                checked={Boolean(row.done)}
                disabled={readOnly}
                onChange={(event) => update(i, 'done', event.target.checked)}
              />
            )}
            {layout === 'TIMETABLE' && (
              <select
                aria-label="Day"
                value={row.day}
                disabled={readOnly}
                onChange={(event) => update(i, 'day', event.target.value)}
              >
                {days.map((day) => (
                  <option key={day}>{day}</option>
                ))}
              </select>
            )}
            {field(
              row,
              i,
              'text',
              layout === 'TIMETABLE'
                ? 'Subject'
                : layout === 'ANALYTICS'
                  ? 'Label'
                  : 'Item',
            )}
            {layout === 'SHOPPING' && (
              <>
                {field(row, i, 'quantity', 'Quantity')}
                {field(row, i, 'price', 'Price', 'number')}
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={Boolean(row.must)}
                    disabled={readOnly}
                    onChange={(event) =>
                      update(i, 'must', event.target.checked)
                    }
                  />{' '}
                  Must buy
                </label>
              </>
            )}
            {layout === 'TIMETABLE' && (
              <>
                {field(row, i, 'start', 'Start', 'time')}
                {field(row, i, 'end', 'End', 'time')}
                {field(row, i, 'location', 'Location')}
              </>
            )}
            {layout === 'ANALYTICS' &&
              field(row, i, 'value', 'Value', 'number')}
            {!readOnly && (
              <button
                type="button"
                className="icon small"
                aria-label={'Remove row ' + (i + 1)}
                onClick={() => onChange(rows.filter((_, index) => index !== i))}
              >
                <X size={15} />
              </button>
            )}
          </div>
        )
      })}
      {!readOnly && rows.length < 100 && (
        <button type="button" className="button soft" onClick={addRow}>
          <Plus size={16} />
          {layout === 'TIMETABLE'
            ? 'Add time slot'
            : layout === 'ANALYTICS'
              ? 'Add value'
              : 'Add item'}
        </button>
      )}
    </div>
  )
}
