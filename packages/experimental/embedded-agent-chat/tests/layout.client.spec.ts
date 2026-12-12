// @vitest-environment jsdom
/** Layout constraints for pointer gestures, keyboard steps and restored storage. */
import { afterEach, expect, it, vi } from 'vitest'
import { controls, fit, initialRect, saveRect } from '../src/client/panel/layout.ts'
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
const parent = { width: 800, height: 660 }
const start = { x: 140, y: 100, width: 460, height: 400 }

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

it('anchors the opposite edges at every handle and constrains each size independently', () => {
  const { handles } = controls({ ...props, resizable: true })
  expect(handles).toHaveLength(8)
  for (const handle of handles) {
    const grow = fit(
      start,
      parent,
      props,
      handle,
      handle.includes('left') ? -500 : 500,
      handle.includes('top') ? -500 : 500,
    )
    const shrink = fit(
      start,
      parent,
      props,
      handle,
      handle.includes('left') ? 500 : -500,
      handle.includes('top') ? 500 : -500,
    )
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
  expect(controls({ ...props, resizable: restricted }).handles).toEqual(restricted)
})

it('keeps a panel inside even a parent smaller than its minimum', () => {
  expect(fit(start, parent, props, 'move', 900, -500)).toEqual({ ...start, x: 340, y: 0 })
  expect(fit(start, { width: 90, height: 20 }, props)).toEqual({ x: 0, y: 0, width: 90, height: 20 })
  const small = { x: 20, y: 30, width: 200, height: 180 }
  expect(fit(small, parent, props, 'top-left', -500, -500)).toEqual({ x: 0, y: 0, width: 220, height: 210 })
  expect(fit(start, { width: 625, height: 505 }, props, 'bottom-right', 1000, 1000)).toEqual({
    ...start,
    width: 485,
    height: 405,
  })
})

it('restores only coordinates and dimensions for interactive panels with a namespace', () => {
  const { key } = controls({ ...props, draggable: true })
  expect(key).toBeTruthy()
  expect(initialRect(props, key)).toEqual({ x: 10, y: 12, width: 400, height: 350 })
  expect(controls({ ...props, resizable: ['top'] }).key).toBe(key)
  expect(controls({ ...props, resizable: [] }).key).toBeUndefined()
  expect(controls(props).key).toBeUndefined()
  expect(controls({ ...props, draggable: true, persistenceKey: '' }).key).toBeUndefined()
  saveRect(key, start)
  expect(JSON.parse(localStorage.getItem(key!)!)).toEqual(start)
  expect(initialRect(props, key)).toEqual(start)
  const different = { ...props, sessionId: 'private', title: 'private' }
  expect(initialRect(different, key)).toEqual(start)
  saveRect(undefined, start)
  expect(initialRect(props, undefined)).toEqual({ x: 10, y: 12, width: 400, height: 350 })
  expect(localStorage.length).toBe(1)
})

it('falls back safely for damaged data, inaccessible storage and exhausted quota', () => {
  const key = 'bad'
  const fallback = initialRect(props, undefined)
  for (const raw of [
    '{',
    '{}',
    'null',
    '{"x":0,"y":0,"width":-1,"height":100}',
    '{"x":"0","y":0,"width":1,"height":1}',
  ]) {
    localStorage.setItem(key, raw)
    expect(initialRect(props, key)).toEqual(fallback)
  }
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('denied')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('quota')
  })
  expect(initialRect(props, key)).toEqual(fallback)
  expect(() => {
    saveRect(key, start)
  }).not.toThrow()
})
