import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject, type CSSProperties } from 'react'

type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
type Handle = Edge | 'move'
interface Rect { x: number; y: number; width: number; height: number }
interface Size { width: number; height: number }

interface Controls {
  onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void
  onPointerDown(event: PointerEvent<HTMLButtonElement>): void
  onPointerMove(event: PointerEvent<HTMLButtonElement>): void
  onLostPointerCapture(event: PointerEvent<HTMLButtonElement>): void
}

interface ChatLayout {
  style: CSSProperties
  controls(handle: Handle): Controls
  edges: readonly Edge[]
}

const WINDOW_EDGES: readonly Edge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
const DOCK_EDGES: readonly Edge[] = ['n', 'e', 'w', 'ne', 'nw']

function clamp(value: number, lower: number, upper: number) {
  return Math.max(lower, Math.min(value, upper))
}

function fit(rect: Rect, bounds: Size): Rect {
  const width = clamp(rect.width, Math.min(240, bounds.width), bounds.width)
  const height = clamp(rect.height, Math.min(180, bounds.height), bounds.height)
  return { width, height, x: clamp(rect.x, 0, bounds.width - width), y: clamp(rect.y, 0, bounds.height - height) }
}

function change(rect: Rect, handle: Handle, dx: number, dy: number, bounds: Size, docked: boolean): Rect {
  if (handle === 'move') return fit({ ...rect, x: rect.x + dx, y: rect.y + dy }, bounds)
  const w = Math.min(240, bounds.width)
  const h = Math.min(180, bounds.height)
  if (docked) {
    const width = rect.width + (handle.includes('e') ? dx : handle.includes('w') ? -dx : 0)
    const height = rect.height - (handle.includes('n') ? dy : 0)
    return fit({ ...rect, width, height }, bounds)
  }
  const right = rect.x + rect.width
  const bottom = rect.y + rect.height
  const x = handle.includes('w') ? clamp(rect.x + dx, 0, right - w) : rect.x
  const y = handle.includes('n') ? clamp(rect.y + dy, 0, bottom - h) : rect.y
  const nextRight = handle.includes('e') ? clamp(right + dx, x + w, bounds.width) : right
  const nextBottom = handle.includes('s') ? clamp(bottom + dy, y + h, bounds.height) : bottom
  return { x, y, width: nextRight - x, height: nextBottom - y }
}

function restore(key: string | undefined, fallback: Rect): Rect {
  if (key === undefined) return fallback
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (stored === null || typeof stored !== 'object') return fallback
    const values = { ...fallback }
    for (const field of ['x', 'y', 'width', 'height'] as const) {
      const value: unknown = Reflect.get(stored, field)
      if (typeof value === 'number' && Number.isFinite(value)) values[field] = value
    }
    return values
  } catch (_unavailableStorage) {
    return fallback
  }
}

/** Keep the frame inside its business panel and bind its move and resize controls.
 * @param frame - mounted frame used to identify the containing panel.
 * @param visible - whether the frame currently has a DOM element.
 * @param docked - whether the bottom launcher anchors this frame.
 * @param initial - first size when no persisted value exists.
 * @param key - consumer-owned layout storage key.
 * @returns Bounded frame style and bindings for its controls.
 */
export function useChatLayout(
  frame: RefObject<HTMLElement | null>, visible: boolean, docked: boolean, initial: Size | undefined, key: string | undefined,
): ChatLayout {
  const [rect, setRect] = useState(() => restore(key, { x: 16, y: 16, width: initial?.width ?? 560, height: initial?.height ?? 600 }))
  const [bounds, setBounds] = useState<Size>()
  const gesture = useRef<{
    pointerId: number
    x: number
    y: number
    start: Rect
    next: Rect
    bounds: Size
  } | undefined>(undefined)
  useLayoutEffect(() => {
    if (!visible) return
    const anchor = frame.current?.parentElement
    if (anchor === undefined || anchor === null) return
    const panel = docked ? anchor.parentElement : anchor
    if (panel === null) return
    const measure = () => {
      setBounds({
        width: panel.clientWidth,
        height: Math.max(0, panel.clientHeight - (docked ? anchor.offsetHeight : 0)),
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(panel)
    if (docked) observer.observe(anchor)
    return () => {
      observer.disconnect()
      gesture.current = undefined
    }
  }, [visible, docked, frame])

  const current = bounds === undefined ? rect : fit(rect, bounds)
  const style = docked
    ? { width: current.width, height: current.height, bottom: '100%', left: 0 }
    : { width: current.width, height: current.height, top: current.y, left: current.x }

  function save(next: Rect) {
    setRect(next)
    if (key === undefined) return
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch (_unavailableStorage) {
      // Layout remains usable in memory when persistence is denied.
    }
  }

  function controls(handle: Handle) {
    return {
      onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
        if (bounds === undefined || !event.key.startsWith('Arrow')) return
        const step = event.shiftKey ? 32 : 8
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
        event.preventDefault()
        save(change(current, handle, dx, dy, bounds, docked))
      },
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (bounds === undefined || event.button !== 0) return
        const { pointerId, clientX, clientY } = event
        if (gesture.current !== undefined) return
        event.currentTarget.setPointerCapture(pointerId)
        gesture.current = { pointerId, x: clientX, y: clientY, start: current, next: current, bounds }
      },
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        const active = gesture.current
        if (active?.pointerId !== event.pointerId) return
        active.next = change(active.start, handle, event.clientX - active.x, event.clientY - active.y, active.bounds, docked)
        setRect(active.next)
      },
      onLostPointerCapture(event: PointerEvent<HTMLButtonElement>) {
        const active = gesture.current
        if (active?.pointerId !== event.pointerId) return
        gesture.current = undefined
        save(active.next)
      },
    }
  }

  return { style, controls, edges: docked ? DOCK_EDGES : WINDOW_EDGES }
}
