import { mix, rgb } from '../../convex/lib/look'

const hex = parts => `#${parts.map(n => Math.round(n).toString(16).padStart(2, '0')).join('')}`

async function open(file) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } catch {
    throw "That file isn't a picture this browser can open. Try a PNG or JPG."
  } finally {
    URL.revokeObjectURL(url)
  }
}

function draw(image, maxWidth, maxHeight) {
  // A few SVGs don't say how big they are.
  const [width, height] = [image.naturalWidth || 300, image.naturalHeight || 150]
  const scale = Math.min(maxWidth / width, maxHeight / height, image.src.includes('svg') ? Infinity : 1)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(Math.round(width * scale), 1)
  canvas.height = Math.max(Math.round(height * scale), 1)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return { canvas, context }
}

/** Any picture as a PNG small enough for an invoice or email. */
export async function logoFrom(file) {
  const image = await open(file)
  for (const width of [600, 400, 240]) {
    const { canvas } = draw(image, width, width / 2)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (blob && blob.size <= 380_000) return blob.arrayBuffer()
  }
  throw 'That picture is too detailed for a logo. Try a simpler one.'
}

/** The strongest colors in some pixels, most used first. Whites, grays and see-through parts are skipped. */
export function mainColors(data, limit = 4) {
  const groups = new Map()
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]]
    const spread = Math.max(r, g, b) - Math.min(r, g, b)
    if (a < 200 || spread < 30 || Math.min(r, g, b) > 225) continue
    const key = [r, g, b].map(n => n >> 5).join()
    const group = groups.get(key) ?? { n: 0, sum: [0, 0, 0] }
    group.n++
    group.sum = group.sum.map((n, j) => n + [r, g, b][j])
    groups.set(key, group)
  }
  const found = []
  for (const { n, sum } of [...groups.values()].sort((a, b) => b.n - a.n)) {
    const color = sum.map(part => part / n)
    // Shades next to one already found are the same color to a person.
    if (found.every(other => Math.hypot(...other.map((part, j) => part - color[j])) > 70)) found.push(color)
    if (found.length === limit) break
  }
  return found.map(hex)
}

/** Ready-made looks from a logo that is already saved. */
export async function colorsOf(url) {
  const blob = await (await fetch(url)).blob()
  const { canvas, context } = draw(await open(blob), 80, 80)
  return mainColors(context.getImageData(0, 0, canvas.width, canvas.height).data)
}

const light = color => { const [r, g, b] = rgb(color); return (r * 299 + g * 587 + b * 114) / 1000 > 120 }

/** One brand color turned into all three: a dark version for buttons, a hint of it behind everything. */
export const lookFrom = color => ({
  accent: color,
  button: light(color) ? mix(color, '#000000', 0.72) : mix(color, '#000000', 0.3),
  paper: mix('#f3f3f1', color, 0.04),
})
