/** Container-local placement and resizing for embedded panels. */
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

interface Size {
  width: number
  height: number
}

interface Box extends Size {
  x: number
  y: number
}

type Direction = 'move' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
type Layout = 'floating' | 'docked'

const minimumWidth = 280
const minimumHeight = 210
const step = 16

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value))
}

function place(box: Box, bounds: Size, layout: Layout): Box {
  const width = clamp(box.width, Math.min(minimumWidth, bounds.width), bounds.width)
  const height = clamp(box.height, Math.min(minimumHeight, bounds.height), bounds.height)
  return {
    width,
    height,
    x: layout === 'docked' ? bounds.width - width : clamp(box.x, 0, bounds.width - width),
    y: layout === 'docked' ? bounds.height - height : clamp(box.y, 0, bounds.height - height),
  }
}

function transform(box: Box, bounds: Size, direction: Direction, dx: number, dy: number, layout: Layout): Box {
  if (direction === 'move') return place({ ...box, x: box.x + dx, y: box.y + dy }, bounds, layout)
  const minWidth = Math.min(minimumWidth, bounds.width)
  const minHeight = Math.min(minimumHeight, bounds.height)
  const right = box.x + box.width
  const bottom = box.y + box.height
  const x = direction.includes('w') ? clamp(box.x + dx, 0, right - minWidth) : box.x
  const y = direction.includes('n') ? clamp(box.y + dy, 0, bottom - minHeight) : box.y
  const nextRight = direction.includes('e') ? clamp(right + dx, box.x + minWidth, bounds.width) : right
  const nextBottom = direction.includes('s') ? clamp(bottom + dy, box.y + minHeight, bounds.height) : bottom
  return place({ x, y, width: nextRight - x, height: nextBottom - y }, bounds, layout)
}

function load(key: string | undefined): Box | undefined {
  if (key === undefined) return undefined
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (typeof value !== 'object' || value === null || !('width' in value) || !('height' in value)) return undefined
    const { width, height } = value
    const x = 'x' in value ? value.x : 'left' in value ? value.left : 0
    const y = 'y' in value ? value.y : 'top' in value ? value.top : 0
    if (
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      ![width, height, x, y].every(Number.isFinite) ||
      width <= 0 ||
      height <= 0
    )
      return undefined
    return { width, height, x, y }
  } catch (_storageUnavailable) {
    return undefined
  }
}

function save(key: string | undefined, box: Box): void {
  if (key === undefined) return
  try {
    localStorage.setItem(key, JSON.stringify(box))
  } catch (_storageUnavailable) {
    // An unavailable preferences store does not prevent moving the panel.
  }
}

interface Drag {
  pointerId: number
  clientX: number
  clientY: number
  direction: Direction
  start: Box
}

interface GeometryOptions {
  layout: Layout
  initialSize: Size
  persistenceKey?: string | undefined
}

interface PanelGesture {
  onPointerDown(event: PointerEvent<HTMLElement>): void
  onPointerMove(event: PointerEvent<HTMLElement>): void
  onPointerUp(event: PointerEvent<HTMLElement>): void
  onLostPointerCapture(): void
  onKeyDown(event: KeyboardEvent<HTMLElement>): void
}

interface PanelGeometry {
  measureRef: (element: HTMLDivElement | null) => void
  visual: Box | undefined
  gesture: (direction: Direction) => PanelGesture
}

/**
 * Track the available rectangle and handle pointer and keyboard gestures.
 * @param options - panel placement, initial dimensions, and optional storage key.
 * @returns the measurement target, panel geometry, and gesture bindings.
 */
export function usePanelGeometry(options: GeometryOptions): PanelGeometry {
  const { layout, initialSize, persistenceKey } = options
  const [surface, setSurface] = useState<HTMLDivElement | null>(null)
  const [bounds, setBounds] = useState<Size>()
  const [preferred, setPreferred] = useState<Box | undefined>(() => load(persistenceKey))
  const drag = useRef<Drag | undefined>(undefined)
  const visual =
    bounds === undefined
      ? undefined
      : place(
        preferred ?? {
          ...initialSize,
          x: Math.max(0, bounds.width - initialSize.width - 16),
          y: Math.max(0, bounds.height - initialSize.height - 16),
        },
        bounds,
        layout,
      )

  useLayoutEffect(() => {
    if (surface === null) return
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = surface
      setBounds(previous => (previous?.width === width && previous.height === height ? previous : { width, height }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(surface)
    return () => {
      observer.disconnect()
      drag.current = undefined
    }
  }, [surface])

  const measureRef = useCallback((element: HTMLDivElement | null) => {
    setSurface(element)
  }, [])

  function gesture(direction: Direction) {
    return {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        if (visual === undefined || event.button !== 0) return
        event.preventDefault()
        event.currentTarget.focus()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = {
          pointerId: event.pointerId,
          clientX: event.clientX,
          clientY: event.clientY,
          direction,
          start: visual,
        }
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const current = drag.current
        if (bounds === undefined || current?.pointerId !== event.pointerId) return
        const dx = event.clientX - current.clientX
        const dy = event.clientY - current.clientY
        setPreferred(transform(current.start, bounds, current.direction, dx, dy, layout))
      },
      onPointerUp(event: PointerEvent<HTMLElement>) {
        const current = drag.current
        if (bounds === undefined || current?.pointerId !== event.pointerId) return
        drag.current = undefined
        const dx = event.clientX - current.clientX
        const dy = event.clientY - current.clientY
        const next = transform(current.start, bounds, current.direction, dx, dy, layout)
        setPreferred(next)
        save(persistenceKey, next)
      },
      onLostPointerCapture() {
        drag.current = undefined
      },
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        if (visual === undefined || bounds === undefined) return
        const dx = (event.key === 'ArrowRight' ? step : 0) - (event.key === 'ArrowLeft' ? step : 0)
        const dy = (event.key === 'ArrowDown' ? step : 0) - (event.key === 'ArrowUp' ? step : 0)
        if (dx === 0 && dy === 0) return
        event.preventDefault()
        const next = transform(visual, bounds, direction, dx, dy, layout)
        setPreferred(next)
        save(persistenceKey, next)
      },
    }
  }

  return { measureRef, visual, gesture }
}

/** Floating window resize edges, including all four corners. */
export const windowEdges = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const

/** Dock resize edges facing into the container. */
export const dockEdges = ['n', 'nw', 'w'] as const
