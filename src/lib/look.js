import { useLayoutEffect } from 'react'
import { DEFAULT_LOOK, FONTS, palette, rgb } from '../../convex/lib/look'

const ROUND = {
  square: { btn: 3, field: 3, card: 3, tag: 2 },
  soft: { btn: 10, field: 8, card: 14, tag: 6 },
  round: { btn: 24, field: 14, card: 24, tag: 20 },
}

const FALLBACK = {
  sans: "'Helvetica Neue', Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
}
export function fontFamily(id) {
  const font = FONTS[id] ?? FONTS[DEFAULT_LOOK.text]
  return `'${font.name}', ${FALLBACK[font.kind]}`
}

const dashed = name => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)

/** A look as CSS variables: on the whole page, or as the `style` of a preview. */
export function lookStyle(look) {
  const style = { '--font-heading': fontFamily(look.heading), '--font-text': fontFamily(look.text) }
  for (const [name, hex] of Object.entries(palette(look))) style[`--${dashed(name)}`] = rgb(hex).join(' ')
  for (const [name, size] of Object.entries(ROUND[look.corners] ?? ROUND.soft)) style[`--round-${name}`] = `${size}px`
  return style
}

const KEY = 'invoicer.look'

export function putOnPage(look) {
  for (const [name, value] of Object.entries(lookStyle(look))) document.documentElement.style.setProperty(name, value)
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', palette(look).paper)
}

/** Shows a look on the whole page for as long as the component is there. */
export function useLook(look, { remember = false } = {}) {
  const text = JSON.stringify(look)
  useLayoutEffect(() => {
    putOnPage(JSON.parse(text))
    if (remember) localStorage.setItem(KEY, text)
  }, [text, remember])
}

/** Before anything is drawn: this device's last look, so the page doesn't flash. */
export function startLook() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    if (saved) putOnPage({ ...DEFAULT_LOOK, ...saved })
  } catch {
    localStorage.removeItem(KEY)
  }
}

export function forgetLook() {
  localStorage.removeItem(KEY)
  putOnPage(DEFAULT_LOOK)
}
