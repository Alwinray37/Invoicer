import { expect, test } from 'vitest'
import { checkLook, contrast, DEFAULT_LOOK, palette } from '../../convex/lib/look'
import { lookFrom, mainColors } from './picture'
import { deviceName } from './push'

const pixels = (...groups) => groups.flatMap(([n, ...rgba]) => Array(n).fill(rgba).flat())

test('finds the strongest colors of a logo', () => {
  const data = pixels([50, 255, 255, 255, 255], [40, 20, 90, 200, 255], [10, 28, 96, 208, 255], [20, 220, 60, 40, 255], [90, 0, 200, 0, 20], [30, 90, 90, 92, 255])
  // White, gray and see-through pixels don't count, and near shades are one color.
  expect(mainColors(data)).toEqual(['#145ac8', '#dc3c28'])
  expect(mainColors(pixels([10, 0, 0, 0, 255]))).toEqual([])
})

test.each(['#ffe600', '#145ac8', '#000080', '#ffffff', '#7a7a7a'])('one brand color makes a readable look: %s', color => {
  const look = { ...DEFAULT_LOOK, ...lookFrom(color) }
  expect(() => checkLook(look)).not.toThrow()
  const colors = palette(look)
  expect(contrast(colors.button, colors.onButton)).toBeGreaterThanOrEqual(4.5)
  expect(contrast(colors.accent, colors.onAccent)).toBeGreaterThanOrEqual(4.5)
  expect(contrast(colors.ink, colors.paper)).toBeGreaterThanOrEqual(4.5)
})

test.each([
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1', true, 'Safari on iPhone'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15', true, 'Safari on iPad'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', false, 'Chrome on Mac'],
  ['Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0', false, 'Edge on Windows'],
])('names a device', (agent, touch, name) => expect(deviceName(agent, touch)).toBe(name))
