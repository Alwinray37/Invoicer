import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import Icon from './Icon'

const WIDTH = 78 // of each action

/**
 * A row that slides left to show shortcuts, like in a mail app. They are only
 * shortcuts: everything here can also be done on the page the row opens.
 */
export default function SwipeRow({ acts, children }) {
  const x = useMotionValue(0)
  const [open, setOpen] = useState(false)
  const dragged = useRef(false)
  const reach = -WIDTH * acts.length
  const show = useTransform(x, [reach, 0], [1, 0.4])
  const settle = on => {
    setOpen(on)
    animate(x, on ? reach : 0, { type: 'spring', stiffness: 500, damping: 42 })
  }
  if (acts.length === 0) return children
  return (
    <div data-swipe className="relative overflow-hidden -mx-4">
      <motion.div style={{ opacity: show }} aria-hidden={!open} inert={open ? undefined : ''} className="absolute inset-y-0 right-0 flex">
        {acts.map(({ label, icon, to, href, primary }) => {
          const look = { style: { width: WIDTH }, className: `flex flex-col items-center justify-center gap-1 text-[12px] font-semibold ${primary ? 'bg-button text-on-button' : 'bg-soft'}` }
          const inside = <><Icon name={icon} size={20} />{label}</>
          return to ? <Link key={label} to={to} {...look}>{inside}</Link> : <a key={label} href={href} {...look}>{inside}</a>
        })}
      </motion.div>
      <motion.div
        style={{ x, touchAction: 'pan-y' }} className="relative bg-white px-4"
        drag="x" dragDirectionLock dragConstraints={{ left: reach, right: 0 }} dragElastic={0.08} dragMomentum={false}
        onDragStart={() => { dragged.current = true }}
        onDragEnd={(_, { offset, velocity }) => {
          settle(velocity.x < -250 || (velocity.x < 250 && (open ? offset.x < 30 : offset.x < reach / 3)))
          setTimeout(() => { dragged.current = false })
        }}
        onDragStartCapture={e => e.preventDefault()} // the browser's own dragging of links
        onClickCapture={e => {
          // Letting go after a swipe, or tapping an open row, shouldn't open the page.
          if (!dragged.current && !open) return
          e.preventDefault()
          e.stopPropagation()
          if (!dragged.current) settle(false)
        }}
      >
        {children}
      </motion.div>
    </div>
  )
}
