/** Bounded floating and docked conversation geometry. */
import {
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import type { AgentChatProps } from './types.ts'

interface Geometry {
  x: number
  y: number
  width: number
  height: number
}
interface Bounds {
  width: number
  height: number
}
type Mode = 'window' | 'dock'
type Edge = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
type Operation = Edge | 'move'
const windowEdges: readonly Edge[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']
const dockEdges: readonly Edge[] = ['n', 'nw', 'w']
const minimum = { width: 260, height: 200 }

function valid(value: unknown): value is Geometry {
  if (typeof value !== 'object' || value === null) return false
  const fields = value as Partial<Geometry>
  return (
    Number.isFinite(fields.x) &&
    Number.isFinite(fields.y) &&
    typeof fields.width === 'number' &&
    Number.isFinite(fields.width) &&
    fields.width > 0 &&
    typeof fields.height === 'number' &&
    Number.isFinite(fields.height) &&
    fields.height > 0
  )
}

function initial(props: AgentChatProps): Geometry {
  if (props.persistenceKey !== undefined) {
    try {
      const raw: unknown = JSON.parse(globalThis.localStorage.getItem(props.persistenceKey) ?? 'null')
      if (valid(raw)) return raw
    } catch (_error) {
      // Storage can be disabled or contain invalid JSON.
    }
  }
  return { x: 16, y: 16, width: props.initialSize?.width ?? 560, height: props.initialSize?.height ?? 600 }
}

function limit(value: number, min: number, max: number): number {
  return Math.max(Math.min(min, max), Math.min(value, max))
}

function within(value: Geometry, bounds: Bounds): Geometry {
  const width = limit(value.width, minimum.width, bounds.width)
  const height = limit(value.height, minimum.height, bounds.height)
  return { width, height, x: limit(value.x, 0, bounds.width - width), y: limit(value.y, 0, bounds.height - height) }
}

function update(value: Geometry, operation: Operation, dx: number, dy: number, bounds: Bounds, mode: Mode): Geometry {
  if (operation === 'move') return within({ ...value, x: value.x + dx, y: value.y + dy }, bounds)
  if (mode === 'dock')
    return within(
      {
        ...value,
        width: value.width - (operation.includes('w') ? dx : 0),
        height: value.height - (operation.includes('n') ? dy : 0),
      },
      bounds,
    )
  const { x, y, width, height } = value
  const left = operation.includes('w') ? limit(x + dx, 0, Math.max(0, x + width - minimum.width)) : x
  const top = operation.includes('n') ? limit(y + dy, 0, Math.max(0, y + height - minimum.height)) : y
  const right = operation.includes('e') ? limit(x + width + dx, x + minimum.width, bounds.width) : x + width
  const bottom = operation.includes('s') ? limit(y + height + dy, y + minimum.height, bounds.height) : y + height
  return within({ x: left, y: top, width: right - left, height: bottom - top }, bounds)
}

/**
 * Size the panel within the business container and implement pointer and keyboard movement.
 * @param props - Initial dimensions and optional storage key.
 * @param mode - Floating or bottom-anchored layout.
 * @param visible - Whether the panel has a committed element to measure.
 * @returns Element ref, placement styles and move/resize control handlers.
 */
export function useGeometry(
  props: AgentChatProps,
  mode: Mode,
  visible: boolean,
): {
  panel: RefObject<HTMLElement | null>
  controls: (
    operation: Operation,
  ) => Pick<
    ButtonHTMLAttributes<HTMLButtonElement>,
    'onPointerDown' | 'onPointerMove' | 'onLostPointerCapture' | 'onKeyDown'
  >
  style: CSSProperties
  edges: readonly Edge[]
} {
  const panel = useRef<HTMLElement | null>(null)
  const [desired, setDesired] = useState(() => initial(props))
  const [bounds, setBounds] = useState<Bounds | null>(null)
  const drag = useRef<{ id: number; x: number; y: number; start: Geometry; last: Geometry } | null>(null)
  useLayoutEffect(() => {
    const anchor = panel.current?.parentElement
    const container = mode === 'dock' ? anchor?.parentElement : anchor
    if (!visible || anchor == null || container == null) return
    const measure = () => {
      setBounds({
        width: container.clientWidth,
        height: Math.max(0, container.clientHeight - (mode === 'dock' ? anchor.offsetHeight : 0)),
      })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    if (mode === 'dock') observer.observe(anchor)
    measure()
    return () => {
      observer.disconnect()
      drag.current = null
    }
  }, [mode, visible])

  const geometry = bounds === null ? desired : within(desired, bounds)
  const commit = (value: Geometry) => {
    setDesired(value)
    if (props.persistenceKey === undefined) return
    try {
      globalThis.localStorage.setItem(props.persistenceKey, JSON.stringify(value))
    } catch (_error) {
      // The browser may deny storage access or exhaust its quota.
    }
  }

  const controls = (operation: Operation) => ({
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: geometry, last: geometry }
    },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      const pointer = drag.current
      if (pointer?.id !== event.pointerId || bounds === null) return
      pointer.last = update(
        pointer.start,
        operation,
        event.clientX - pointer.x,
        event.clientY - pointer.y,
        bounds,
        mode,
      )
      setDesired(pointer.last)
    },
    onLostPointerCapture(event: PointerEvent<HTMLButtonElement>) {
      const pointer = drag.current
      if (pointer?.id !== event.pointerId) return
      drag.current = null
      commit(pointer.last)
    },
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (bounds === null) return
      const step = event.shiftKey ? 24 : 8
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
      if (dx === 0 && dy === 0) return
      event.preventDefault()
      commit(update(geometry, operation, dx, dy, bounds, mode))
    },
  })
  const style: CSSProperties = {
    width: geometry.width,
    height: geometry.height,
    ...(mode === 'window' ? { left: geometry.x, top: geometry.y } : {}),
  }
  return { panel, controls, style, edges: mode === 'window' ? windowEdges : dockEdges }
}
