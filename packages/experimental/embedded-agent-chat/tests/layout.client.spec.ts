// @vitest-environment jsdom
/** Layout constraints for pointer gestures, keyboard steps and restored storage. */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { clampRect, resizeHandles, transformRect } from '../src/client/panel/layout.ts'
import { useStoredLayout } from '../src/client/behaviors/layout.ts'
import type { FloatingAgentChatViewProps } from '../src/client/index.ts'
import type { ResizeDirection } from '../src/client/panel/props.ts'

const props: FloatingAgentChatViewProps = {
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
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

it('anchors the opposite edges at every handle and constrains each size independently', () => {
  const handles = resizeHandles(true)
  expect(handles).toHaveLength(8)
  for (const handle of handles) {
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
  expect(resizeHandles(restricted)).toEqual(restricted)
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

const storageKey = 'dsh.embedded-agent-chat.demo'
const initial = { x: 10, y: 12, width: 400, height: 350 }

it('restores layout only with a key and an enabled move or resize handle', () => {
  localStorage.setItem(storageKey, JSON.stringify({ ...start, title: 'ignored' }))
  const read = vi.spyOn(Storage.prototype, 'getItem')
  const write = vi.spyOn(Storage.prototype, 'setItem')
  const { result, rerender } = renderHook((options: FloatingAgentChatViewProps) => useStoredLayout(options), {
    initialProps: props,
  })

  expect(result.current.rect).toEqual(initial)
  rerender({ ...props, resizable: [] })
  rerender({ ...props, persistenceKey: '', draggable: true })
  expect(read).not.toHaveBeenCalled()
  const moved = { ...initial, x: 70 }
  act(() => { result.current.onRectChange?.(moved, initial) })
  expect(result.current.rect).toEqual(moved)
  expect(write).not.toHaveBeenCalled()

  rerender({ ...props, resizable: ['top'] })
  expect(read).toHaveBeenCalledExactlyOnceWith(storageKey)
  expect(result.current.rect).toEqual(start)
  rerender(props)
  expect(result.current.rect).toEqual(initial)
  rerender({ ...props, draggable: true })
  expect(result.current.rect).toEqual(start)
  expect(write).not.toHaveBeenCalled()
})

it('persists only the rectangle and keeps the layout across Session changes', () => {
  const options = { ...props, draggable: true, sessionId: 'first' }
  const { result, rerender } = renderHook((input: FloatingAgentChatViewProps) => useStoredLayout(input), {
    initialProps: options,
  })
  const read = vi.spyOn(Storage.prototype, 'getItem')
  act(() => { result.current.onRectChange?.(start, initial) })
  rerender({ ...options, sessionId: 'second', title: 'Changed' })
  expect(read).not.toHaveBeenCalled()
  expect(result.current.rect).toEqual(start)
  expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual(start)
  expect(localStorage.length).toBe(1)
})

it('falls back to the initial rectangle for damaged data', () => {
  for (const raw of [
    '{',
    '{}',
    'null',
    '{"x":0,"y":0,"width":-1,"height":100}',
    '{"x":0,"y":0,"width":100,"height":0}',
    '{"x":"0","y":0,"width":1,"height":1}',
  ]) {
    localStorage.setItem(storageKey, raw)
    const { result, unmount } = renderHook(() => useStoredLayout({ ...props, draggable: true }))
    expect(result.current.rect).toEqual(initial)
    unmount()
  }
})

it('keeps layout changes in memory when browser storage is unavailable', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('denied')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('quota')
  })
  const { result } = renderHook(() => useStoredLayout({ ...props, draggable: true }))
  expect(result.current.rect).toEqual(initial)
  act(() => { result.current.onRectChange?.(start, initial) })
  expect(result.current.rect).toEqual(start)
})
