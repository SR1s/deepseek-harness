// @vitest-environment jsdom
/** Layout constraints for pointer gestures, keyboard steps and restored storage. */
import { afterEach, expect, it, vi } from 'vitest'
import { clampRect, initialRect, layoutControls, nextPreset, saveRect, transformRect } from '../src/client/panel/layout.ts'
import type { AgentChatViewProps, ResizeDirection } from '../src/client/panel/props.ts'

const props: AgentChatViewProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: 'Title',
  persistenceKey: 'demo',
  initialPosition: { x: 10, y: 12 },
  initialSize: { width: 400, height: 350 },
  minSize: { width: 200, height: 180 },
  maxSize: { width: 520, height: 480 },
}
const containerSize = { width: 800, height: 660 }
const start = { x: 140, y: 100, width: 460, height: 400 }

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

it('anchors the opposite edges at every handle and constrains each size independently', () => {
  const { resizeHandles } = layoutControls({ ...props, resizable: true })
  expect(resizeHandles).toHaveLength(8)
  for (const handle of resizeHandles) {
    const dx = handle.includes('left') ? -500 : 500
    const dy = handle.includes('top') ? -500 : 500
    const grow = transformRect({ start, handle, dx, dy }, containerSize, props)
    const shrink = transformRect({ start, handle, dx: -dx, dy: -dy }, containerSize, props)

    expect(grow.width).toBe(['top', 'bottom'].includes(handle) ? 460 : 520)
    expect(grow.height).toBe(['left', 'right'].includes(handle) ? 400 : 480)
    expect(shrink.width).toBe(['top', 'bottom'].includes(handle) ? 460 : 200)
    expect(shrink.height).toBe(['left', 'right'].includes(handle) ? 400 : 180)
    for (const next of [grow, shrink]) {
      expect(handle.includes('left') ? next.x + next.width : next.x).toBe(handle.includes('left') ? 600 : 140)
      expect(handle.includes('top') ? next.y + next.height : next.y).toBe(handle.includes('top') ? 500 : 100)
    }
  }
  const restricted: ResizeDirection[] = ['top', 'left', 'top-left']
  expect(layoutControls({ ...props, resizable: restricted }).resizeHandles).toEqual(restricted)
})

it('keeps a panel inside even a parent smaller than its minimum', () => {
  expect(transformRect({ start, handle: 'move', dx: 900, dy: -500 }, containerSize, props)).toEqual({
    ...start,
    x: 340,
    y: 0,
  })
  expect(clampRect(start, { width: 90, height: 20 }, props)).toEqual({ x: 0, y: 0, width: 90, height: 20 })
  const small = { x: 20, y: 30, width: 200, height: 180 }
  expect(transformRect({ start: small, handle: 'top-left', dx: -500, dy: -500 }, containerSize, props)).toEqual({
    x: 0,
    y: 0,
    width: 220,
    height: 210,
  })
  expect(
    transformRect({ start, handle: 'bottom-right', dx: 1000, dy: 1000 }, { width: 625, height: 505 }, props),
  ).toEqual({
    ...start,
    width: 485,
    height: 405,
  })
})

it('caps a resize at the container even when the starting corner is outside it', () => {
  const outside = { x: -20, y: -30, width: 280, height: 240 }
  const bounds = { width: 350, height: 300 }
  const rect = transformRect({ start: outside, handle: 'bottom-right', dx: 200, dy: 200 }, bounds, props)
  expect(rect).toEqual({ x: 0, y: 0, ...bounds })
})

it('restores only coordinates and dimensions for interactive panels with a namespace', () => {
  const { storageKey } = layoutControls({ ...props, draggable: true })
  expect(storageKey).toBeTruthy()
  expect(initialRect(props, storageKey)).toEqual({ x: 10, y: 12, width: 400, height: 350 })
  expect(layoutControls({ ...props, resizable: ['top'] }).storageKey).toBe(storageKey)
  expect(layoutControls({ ...props, resizable: [] }).storageKey).toBeUndefined()
  expect(layoutControls(props).storageKey).toBeUndefined()
  expect(layoutControls({ ...props, draggable: true, persistenceKey: '' }).storageKey).toBeUndefined()
  saveRect(storageKey, start)
  expect(JSON.parse(localStorage.getItem(storageKey!)!)).toEqual(start)
  expect(initialRect(props, storageKey)).toEqual(start)
  const different = { ...props, sessionId: 'private', title: 'private' }
  expect(initialRect(different, storageKey)).toEqual(start)
  saveRect(undefined, start)
  expect(initialRect(props, undefined)).toEqual({ x: 10, y: 12, width: 400, height: 350 })
  expect(localStorage.length).toBe(1)
})

it('falls back safely for damaged data, inaccessible storage and exhausted quota', () => {
  const storageKey = 'bad'
  const fallback = initialRect(props, undefined)
  for (const raw of [
    '{',
    '{}',
    'null',
    '{"x":0,"y":0,"width":-1,"height":100}',
    '{"x":"0","y":0,"width":1,"height":1}',
  ]) {
    localStorage.setItem(storageKey, raw)
    expect(initialRect(props, storageKey)).toEqual(fallback)
  }
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('denied')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('quota')
  })
  expect(initialRect(props, storageKey)).toEqual(fallback)
  expect(() => {
    saveRect(storageKey, start)
  }).not.toThrow()
})

it('distributes three proportional steps inside a constrained parent and respects conflicting bounds', () => {
  const bounds = { width: 500, height: 480 }
  const small = nextPreset({ ...start, width: 448, height: 480 }, bounds, props)
  const medium = nextPreset({ ...start, ...small }, bounds, props)
  const large = nextPreset({ ...start, ...medium }, bounds, props)
  expect([small, medium, large]).toEqual([
    { width: 336, height: 360 },
    { width: 392, height: 420 },
    { width: 448, height: 480 },
  ])
  expect(nextPreset({ ...start, ...large }, bounds, props)).toEqual(small)
  const tiny = { width: 120, height: 80 }
  expect(clampRect({ ...start, ...nextPreset(start, tiny, props) }, tiny, props)).toEqual({ x: 0, y: 0, ...tiny })
})
