/** Container-relative layout, resize gestures and opt-in layout persistence. */
import {
  useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type PointerEvent,
} from 'react'
import type { AgentChatProps } from '../types.ts'

/** All resize edges of the free Window. */
export const resizeEdges = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const
type Edge = typeof resizeEdges[number]
type Operation = Edge | 'move'
type Mode = 'window' | 'dock'
type Size = { readonly width: number; readonly height: number }
type Rectangle = Size & { readonly x: number; readonly y: number }

const minWidth = 280
const minHeight = 240
const clearance = 8

function clamp(value: number, floor: number, ceiling: number): number {
  return Math.min(Math.max(value, floor), ceiling)
}

function fit(value: Rectangle, bounds: Size): Rectangle {
  const width = clamp(value.width, minWidth, bounds.width)
  const height = clamp(value.height, minHeight, bounds.height)
  return { width, height, x: clamp(value.x, 0, bounds.width - width), y: clamp(value.y, 0, bounds.height - height) }
}

function operate(base: Rectangle, bounds: Size, operation: Operation, dx: number, dy: number): Rectangle {
  if (operation === 'move') return fit({ ...base, x: base.x + dx, y: base.y + dy }, bounds)
  let { x, y, width, height } = base
  if (operation.includes('w')) {
    width = clamp(width - dx, minWidth, x + width)
    x += base.width - width
  } else if (operation.includes('e')) {
    width = clamp(width + dx, minWidth, bounds.width - x)
  }
  if (operation.includes('n')) {
    height = clamp(height - dy, minHeight, y + height)
    y += base.height - height
  } else if (operation.includes('s')) {
    height = clamp(height + dy, minHeight, bounds.height - y)
  }
  return { x, y, width, height }
}

function isGeometry(value: unknown): value is Rectangle {
  return typeof value === 'object' && value !== null
    && 'x' in value && typeof value.x === 'number' && Number.isFinite(value.x)
    && 'y' in value && typeof value.y === 'number' && Number.isFinite(value.y)
    && 'width' in value && typeof value.width === 'number' && Number.isFinite(value.width) && value.width > 0
    && 'height' in value && typeof value.height === 'number' && Number.isFinite(value.height) && value.height > 0
}

function load(key: string | undefined, initial: Size | undefined, mode: Mode): Rectangle {
  if (key !== undefined) {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
      if (isGeometry(stored)) return stored
    } catch (_storageError) {
      // The layout starts from the caller's size when storage fails.
    }
  }
  return { x: 16, y: 16, width: initial?.width ?? 560, height: initial?.height ?? (mode === 'dock' ? 720 : 600) }
}

function save(key: string | undefined, value: Rectangle): void {
  if (key === undefined) return
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (_storageError) {
    // The in-memory geometry remains usable when storage is denied.
  }
}

interface Drag {
  readonly pointer: number
  readonly operation: Operation
  readonly originX: number
  readonly originY: number
  readonly base: Rectangle
  current: Rectangle
}

const directions = new Map<string, readonly [number, number]>([
  ['ArrowLeft', [-1, 0]], ['ArrowRight', [1, 0]], ['ArrowUp', [0, -1]], ['ArrowDown', [0, 1]],
])

type FrameControls = Pick<ComponentProps<'button'>,
  'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onLostPointerCapture' | 'onKeyDown'>

interface FrameBinding {
  readonly element: (node: HTMLElement | null) => void
  readonly style: CSSProperties
  readonly move: FrameControls
  readonly resize: (edge: Edge) => FrameControls
}

/**
 * Measure the local container and bind pointer/keyboard geometry controls.
 * @param mode - free floating or bottom anchored.
 * @param shown - whether a floating frame is mounted.
 * @param props - the initial size and optional layout storage key.
 * @returns geometry, container ref and control handlers.
 */
export function useFrame(mode: Mode, shown: boolean, props: AgentChatProps): FrameBinding {
  const { persistenceKey, initialSize } = props
  const [preferred, setPreferred] = useState(() => load(persistenceKey, initialSize, mode))
  const [element, setElement] = useState<HTMLElement | null>(null)
  const [bounds, setBounds] = useState<Size>()
  const drag = useRef<Drag | null>(null)

  useLayoutEffect(() => {
    const parent = element?.parentElement
    if (element === null || parent == null) return
    const measure = () => {
      const width = parent.clientWidth
      const height = mode === 'window' ? parent.clientHeight
        : element.getBoundingClientRect().top - parent.getBoundingClientRect().top - clearance
      setBounds(previous => previous?.width === width && previous.height === height
        ? previous : { width, height: Math.max(0, height) })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(parent)
    if (mode === 'dock') observer.observe(element)
    measure()
    return () => { observer.disconnect() }
  }, [element, mode, shown])

  useLayoutEffect(() => {
    if (!shown && drag.current !== null) {
      setPreferred(drag.current.base)
      drag.current = null
    }
  }, [shown])

  const available = bounds ?? { width: preferred.width + preferred.x, height: preferred.height + preferred.y }
  const fitted = fit(preferred, available)
  const displayed = mode === 'window' ? fitted
    : { ...fitted, x: available.width - fitted.width, y: available.height - fitted.height }
  const style: CSSProperties = mode === 'window'
    ? { left: displayed.x, top: displayed.y, width: displayed.width, height: displayed.height }
    : { width: displayed.width, height: displayed.height }

  function controls(operation: Operation): FrameControls {
    function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (event.button !== 0 || drag.current !== null) return
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = {
        pointer: event.pointerId, operation, originX: event.clientX, originY: event.clientY,
        base: displayed, current: displayed,
      }
    }

    function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      const active = drag.current
      if (active === null || active.pointer !== event.pointerId) return
      active.current = operate(active.base, available, active.operation,
        event.clientX - active.originX, event.clientY - active.originY)
      setPreferred(active.current)
    }

    function onPointerUp(event: PointerEvent<HTMLButtonElement>) {
      const active = drag.current
      if (active === null || active.pointer !== event.pointerId) return
      drag.current = null
      save(persistenceKey, active.current)
    }

    function onLostPointerCapture(event: PointerEvent<HTMLButtonElement>) {
      const active = drag.current
      if (active === null || active.pointer !== event.pointerId) return
      drag.current = null
      setPreferred(active.base)
    }

    function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      const direction = directions.get(event.key)
      if (direction === undefined) return
      event.preventDefault()
      const step = event.shiftKey ? 24 : 8
      const next = operate(displayed, available, operation, direction[0] * step, direction[1] * step)
      setPreferred(next)
      save(persistenceKey, next)
    }

    return { onPointerDown, onPointerMove, onPointerUp, onLostPointerCapture, onKeyDown }
  }

  return { element: setElement, style, move: controls('move'), resize: controls }
}
