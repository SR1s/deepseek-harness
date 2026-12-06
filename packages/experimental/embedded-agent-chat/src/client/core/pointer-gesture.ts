/** Shared pointer-capture and keyboard geometry controllers for Window and Dock surfaces. */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  arrowKeyDelta,
  clampDockSize,
  clampWindowRect,
  defaultDockSize,
  defaultWindowRect,
  moveWindowRect,
  readPersistedDockSize,
  readPersistedWindowRect,
  resizeDockSize,
  resizeWindowRect,
  writePersistedDockSize,
  writePersistedWindowRect,
  type ContainerBounds,
  type DockResizeEdge,
  type WindowRect,
  type WindowResizeEdge,
} from './layout-math.ts'
import type { AgentChatSize } from './types.ts'

const FALLBACK_CONTAINER: ContainerBounds = { width: 1024, height: 768 }

function resolveHostElement(element: HTMLElement): HTMLElement | null {
  return element.offsetParent instanceof HTMLElement ? element.offsetParent : element.parentElement
}

function measureElementContainer(element: HTMLElement): ContainerBounds {
  const host = resolveHostElement(element)
  if (host !== null) {
    const rect = host.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) return { width: rect.width, height: rect.height }
    if (host.clientWidth > 0 && host.clientHeight > 0) return { width: host.clientWidth, height: host.clientHeight }
  }
  if (window.innerWidth > 0 && window.innerHeight > 0) {
    return { width: window.innerWidth, height: window.innerHeight }
  }
  return FALLBACK_CONTAINER
}

function observeContainer(
  element: HTMLElement,
  onResize: (bounds: ContainerBounds) => void,
): () => void {
  const read = (): void => {
    onResize(measureElementContainer(element))
  }
  read()
  const host = resolveHostElement(element)
  let observer: ResizeObserver | null = null
  if (typeof ResizeObserver === 'function' && host !== null) {
    observer = new ResizeObserver(read)
    observer.observe(host)
  }
  window.addEventListener('resize', read)
  return () => {
    observer?.disconnect()
    window.removeEventListener('resize', read)
  }
}

interface PointerSession<TState> {
  readonly pointerId: number
  readonly element: HTMLElement
  readonly startX: number
  readonly startY: number
  readonly origin: TState
  readonly apply: (origin: TState, dx: number, dy: number) => TState
}

function trySetPointerCapture(element: HTMLElement, pointerId: number): void {
  if (typeof element.setPointerCapture !== 'function') return
  try {
    element.setPointerCapture(pointerId)
  } catch (_captureUnavailable) {
    // Synthetic pointer events have no active OS pointer to capture.
  }
}

function tryReleasePointerCapture(element: HTMLElement, pointerId: number): void {
  if (typeof element.hasPointerCapture !== 'function' || typeof element.releasePointerCapture !== 'function') return
  try {
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId)
  } catch (_releaseUnavailable) {
    // Pointer capture was already released by the browser.
  }
}

interface SurfaceGeometrySpec<TState> {
  readonly active: boolean
  readonly persistenceKey: string | undefined
  readonly readStored: (key: string | undefined) => TState | null
  readonly writeStored: (key: string | undefined, value: TState) => void
  readonly computeDefault: (container: ContainerBounds) => TState
  readonly clampState: (state: TState, container: ContainerBounds) => TState
}

function useSurfaceGeometry<TState>(spec: SurfaceGeometrySpec<TState>) {
  const { active, persistenceKey, readStored, writeStored, computeDefault, clampState } = spec
  const [element, setElement] = useState<HTMLElement | null>(null)
  const containerRef = useRef<ContainerBounds>(FALLBACK_CONTAINER)
  const [state, setState] = useState<TState>(() => readStored(persistenceKey) ?? computeDefault(FALLBACK_CONTAINER))
  const stateRef = useRef(state)
  stateRef.current = state
  const [interacting, setInteracting] = useState(false)
  const gestureRef = useRef<PointerSession<TState> | null>(null)
  const measuredRef = useRef(false)
  const specRef = useRef({ readStored, computeDefault, clampState })
  specRef.current = { readStored, computeDefault, clampState }

  useLayoutEffect(() => {
    if (!active || element === null) return
    return observeContainer(element, (bounds) => {
      containerRef.current = bounds
      setState((current) => {
        if (!measuredRef.current) {
          measuredRef.current = true
          const stored = specRef.current.readStored(persistenceKey)
          return stored === null
            ? specRef.current.computeDefault(bounds)
            : specRef.current.clampState(stored, bounds)
        }
        return specRef.current.clampState(current, bounds)
      })
    })
  }, [active, element, persistenceKey])

  const endGesture = useCallback((): void => {
    const gesture = gestureRef.current
    if (gesture === null) return
    gestureRef.current = null
    tryReleasePointerCapture(gesture.element, gesture.pointerId)
    setInteracting(false)
    writeStored(persistenceKey, stateRef.current)
  }, [persistenceKey, writeStored])

  useEffect(() => endGesture, [endGesture])

  const startGesture = useCallback((
    event: ReactPointerEvent<HTMLElement>,
    apply: (origin: TState, dx: number, dy: number, container: ContainerBounds) => TState,
  ): void => {
    if (event.button !== 0 || gestureRef.current !== null) return
    event.preventDefault()
    trySetPointerCapture(event.currentTarget, event.pointerId)
    gestureRef.current = {
      pointerId: event.pointerId,
      element: event.currentTarget,
      startX: event.clientX,
      startY: event.clientY,
      origin: stateRef.current,
      apply: (origin, dx, dy) => apply(origin, dx, dy, containerRef.current),
    }
    setInteracting(true)
  }, [])

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLElement>): void => {
    const gesture = gestureRef.current
    if (gesture === null || gesture.pointerId !== event.pointerId) return
    setState(gesture.apply(gesture.origin, event.clientX - gesture.startX, event.clientY - gesture.startY))
  }, [])

  const onPointerEnd = useCallback((event: ReactPointerEvent<HTMLElement>): void => {
    const gesture = gestureRef.current
    if (gesture === null || gesture.pointerId !== event.pointerId) return
    const next = gesture.apply(gesture.origin, event.clientX - gesture.startX, event.clientY - gesture.startY)
    stateRef.current = next
    setState(next)
    endGesture()
  }, [endGesture])

  const nudgeWithKey = useCallback((
    event: ReactKeyboardEvent<HTMLElement>,
    apply: (current: TState, dx: number, dy: number, container: ContainerBounds) => TState,
  ): void => {
    const delta = arrowKeyDelta(event.key, event.shiftKey)
    if (delta === null) return
    event.preventDefault()
    const next = apply(stateRef.current, delta.dx, delta.dy, containerRef.current)
    stateRef.current = next
    setState(next)
    writeStored(persistenceKey, next)
  }, [persistenceKey, writeStored])

  return {
    state,
    interacting,
    elementRef: setElement,
    startGesture,
    onPointerMove,
    onPointerEnd,
    nudgeWithKey,
  }
}

/** Controller returned by {@link useWindowGeometry} for declarative binding in `AgentChatWindow`. */
export interface WindowGeometryController {
  readonly rect: WindowRect
  readonly interacting: boolean
  readonly surfaceRef: (element: HTMLElement | null) => void
  readonly onMovePointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onMoveKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void
  readonly onResizePointerDown: (edge: WindowResizeEdge, event: ReactPointerEvent<HTMLElement>) => void
  readonly onResizeKeyDown: (edge: WindowResizeEdge, event: ReactKeyboardEvent<HTMLElement>) => void
  readonly onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onPointerEnd: (event: ReactPointerEvent<HTMLElement>) => void
}

/**
 * Manage container-clamped position/size, pointer drag/resize, keyboard nudging,
 * and optional localStorage persistence for {@link AgentChatWindow}.
 * @param options - Visibility flag, initial dimensions, and optional persistence key.
 * @returns Reactive rect and event handlers for the window component.
 */
export function useWindowGeometry(options: {
  readonly visible: boolean
  readonly initialSize?: AgentChatSize | undefined
  readonly persistenceKey?: string | undefined
}): WindowGeometryController {
  const { visible, initialSize, persistenceKey } = options
  const core = useSurfaceGeometry<WindowRect>({
    active: visible,
    persistenceKey,
    readStored: readPersistedWindowRect,
    writeStored: writePersistedWindowRect,
    computeDefault: bounds => defaultWindowRect(initialSize, bounds),
    clampState: clampWindowRect,
  })

  const onMovePointerDown = useCallback((event: ReactPointerEvent<HTMLElement>): void => {
    if ((event.target as HTMLElement).closest('button') !== null) return
    core.startGesture(event, moveWindowRect)
  }, [core.startGesture])

  const onResizePointerDown = useCallback((
    edge: WindowResizeEdge,
    event: ReactPointerEvent<HTMLElement>,
  ): void => {
    core.startGesture(event, (origin, dx, dy, bounds) => resizeWindowRect(origin, edge, dx, dy, bounds))
  }, [core.startGesture])

  const onMoveKeyDown = useCallback((event: ReactKeyboardEvent<HTMLElement>): void => {
    core.nudgeWithKey(event, moveWindowRect)
  }, [core.nudgeWithKey])

  const onResizeKeyDown = useCallback((
    edge: WindowResizeEdge,
    event: ReactKeyboardEvent<HTMLElement>,
  ): void => {
    core.nudgeWithKey(event, (current, dx, dy, bounds) => resizeWindowRect(current, edge, dx, dy, bounds))
  }, [core.nudgeWithKey])

  return {
    rect: core.state,
    interacting: core.interacting,
    surfaceRef: core.elementRef,
    onMovePointerDown,
    onMoveKeyDown,
    onResizePointerDown,
    onResizeKeyDown,
    onPointerMove: core.onPointerMove,
    onPointerEnd: core.onPointerEnd,
  }
}

/** Controller returned by {@link useDockGeometry} for declarative binding in `AgentChatDock`. */
export interface DockGeometryController {
  readonly size: AgentChatSize
  readonly interacting: boolean
  readonly rootRef: (element: HTMLElement | null) => void
  readonly onResizePointerDown: (edge: DockResizeEdge, event: ReactPointerEvent<HTMLElement>) => void
  readonly onResizeKeyDown: (edge: DockResizeEdge, event: ReactKeyboardEvent<HTMLElement>) => void
  readonly onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onPointerEnd: (event: ReactPointerEvent<HTMLElement>) => void
}

/**
 * Manage container-clamped panel size, anchored resize gestures, keyboard nudging,
 * and optional localStorage persistence for {@link AgentChatDock}.
 * @param options - Visibility flag, initial dimensions, and optional persistence key.
 * @returns Reactive panel size and event handlers for the dock component.
 */
export function useDockGeometry(options: {
  readonly visible: boolean
  readonly initialSize?: AgentChatSize | undefined
  readonly persistenceKey?: string | undefined
}): DockGeometryController {
  const { initialSize, persistenceKey } = options
  const core = useSurfaceGeometry<AgentChatSize>({
    active: true,
    persistenceKey,
    readStored: readPersistedDockSize,
    writeStored: writePersistedDockSize,
    computeDefault: bounds => defaultDockSize(initialSize, bounds),
    clampState: clampDockSize,
  })

  const onResizePointerDown = useCallback((
    edge: DockResizeEdge,
    event: ReactPointerEvent<HTMLElement>,
  ): void => {
    core.startGesture(event, (origin, dx, dy, bounds) => resizeDockSize(origin, edge, dx, dy, bounds))
  }, [core.startGesture])

  const onResizeKeyDown = useCallback((
    edge: DockResizeEdge,
    event: ReactKeyboardEvent<HTMLElement>,
  ): void => {
    core.nudgeWithKey(event, (current, dx, dy, bounds) => resizeDockSize(current, edge, dx, dy, bounds))
  }, [core.nudgeWithKey])

  return {
    size: core.state,
    interacting: core.interacting,
    rootRef: core.elementRef,
    onResizePointerDown,
    onResizeKeyDown,
    onPointerMove: core.onPointerMove,
    onPointerEnd: core.onPointerEnd,
  }
}
