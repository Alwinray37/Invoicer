import { useEffect, useId, useRef } from 'react'
import { AnimatePresence, motion, useDragControls, useIsPresent } from 'motion/react'
import { usePhone } from '../lib/usePhone'
import { FormError } from './ui'

/** Put windows inside this, each with a `key`, so they also animate on the way out. */
export const Sheets = AnimatePresence

const SPRING = { type: 'spring', stiffness: 420, damping: 40, mass: 0.9 }

/**
 * A window over the page. On a phone it rises from the bottom, where thumbs
 * are, and can be swiped away. The browser's own <dialog> keeps focus inside,
 * closes on Escape and makes the page behind it untouchable.
 */
export function Sheet({ labelledBy, onClose, children }) {
  const ref = useRef(null)
  const drag = useDragControls()
  const phone = usePhone()
  const present = useIsPresent()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog.open) dialog.showModal()
    // A phone would cover half the sheet with its keyboard if a field had focus.
    const field = !window.matchMedia('(max-width: 767px)').matches && dialog.querySelector('input:not([type=file]), select, textarea')
    ;(field || dialog).focus()
    document.documentElement.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.documentElement.style.overflow = ''
    }
  }, [])

  const hidden = phone ? { y: '100%' } : { opacity: 0, scale: 0.96, y: 12 }
  return (
    <dialog
      ref={ref} tabIndex={-1} aria-labelledby={labelledBy} inert={present ? undefined : ''}
      onCancel={e => { e.preventDefault(); onClose() }}
    >
      <motion.div
        aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-[rgb(14_14_14/0.45)]"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
      />
      <motion.div
        data-sheet className="relative flex flex-col w-full md:max-w-[520px] max-h-[92dvh] bg-white rounded-t-[22px] md:rounded-card"
        initial={hidden} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ ...hidden, transition: { duration: 0.2, ease: 'easeIn' } }} transition={SPRING}
        drag={phone ? 'y' : false} dragListener={false} dragControls={drag}
        dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 1 }}
        onDragEnd={(_, { offset, velocity }) => { if (offset.y > 120 || velocity.y > 500) onClose() }}
      >
        {/* Only the handle drags, so text in the form can still be scrolled and selected. */}
        <div aria-hidden="true" data-handle onPointerDown={e => drag.start(e)} className="md:hidden shrink-0 flex justify-center pt-2.5 pb-3.5 touch-none cursor-grab">
          <span className="w-10 h-[5px] rounded-full bg-field" />
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pt-1 pb-[max(20px,env(safe-area-inset-bottom))] md:p-8">{children}</div>
      </motion.div>
    </dialog>
  )
}

/** A form in a window. */
export function Dialog({ title, intro, onClose, onSubmit, submit, busy, busyText = 'Saving…', error, extra, children }) {
  const titleId = useId()
  return (
    <Sheet labelledBy={titleId} onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={e => {
          e.preventDefault()
          e.stopPropagation()
          onSubmit?.(e)
        }}
      >
        <div>
          <h2 id={titleId} className="text-[26px]">{title}</h2>
          {intro && <p className="text-muted mt-1.5">{intro}</p>}
        </div>
        {children}
        <FormError>{error}</FormError>
        <div className="flex gap-2.5 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">{submit ? 'Cancel' : 'Close'}</button>
          {submit && <button type="submit" disabled={busy} className="btn-primary flex-1">{busy ? busyText : submit}</button>}
        </div>
        {extra}
      </form>
    </Sheet>
  )
}
