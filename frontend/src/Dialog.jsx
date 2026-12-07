import React, { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'

export default function Dialog({
  title,
  onClose,
  children,
  wide = false,
  variant = '',
}) {
  const id = useId()
  const currentClose = useRef(onClose)
  currentClose.current = onClose
  useEffect(() => {
    const previous = document.activeElement
    const dialog = document.getElementById(id)
    const initialFocus = dialog?.querySelector('[data-initial-focus]') ?? dialog
    initialFocus?.focus()
    function handle(event) {
      if (!dialog || dialog.closest('.covered-dialog')) return
      if (event.key === 'Escape') {
        event.preventDefault()
        currentClose.current()
      }
      if (event.key !== 'Tab' || !dialog) return
      const focusables = [
        ...dialog.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), summary, a[href]',
        ),
      ].filter((element) => element.getClientRects().length > 0)
      if (!focusables.length) return
      if (
        event.shiftKey &&
        [dialog, focusables[0]].includes(document.activeElement)
      ) {
        event.preventDefault()
        focusables.at(-1).focus()
      } else if (
        !event.shiftKey &&
        document.activeElement === focusables.at(-1)
      ) {
        event.preventDefault()
        focusables[0].focus()
      }
    }
    window.addEventListener('keydown', handle)
    return () => {
      window.removeEventListener('keydown', handle)
      if (previous && document.activeElement === document.body) previous.focus()
    }
  }, [id])
  return (
    <div className="scrim">
      <section
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={['dialog', wide && 'wide', variant]
          .filter(Boolean)
          .join(' ')}
      >
        <header className="dialog-head">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close dialog" onClick={onClose}>
            <X size={19} />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}
