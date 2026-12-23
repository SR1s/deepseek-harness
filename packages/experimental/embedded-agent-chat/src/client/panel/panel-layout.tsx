/** Controlled panel layout for pointer and keyboard gestures. */
import { useCallback, useImperativeHandle, useRef, useState, type ReactNode } from 'react'
import { useDrag } from '@use-gesture/react'
import type { FloatRect, Size } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import { clampRect, resizeHandles, transformRect, type PanelTransform } from './layout.ts'
import type { AgentChatViewInternalProps } from './props.ts'
import css from './panel.module.css'

type GesturePhase = 'start' | 'preview' | 'commit' | 'cancel'

interface Preview {
  handle: PanelTransform['handle']
  start: FloatRect
  rect: FloatRect
}

function sameRect(a: FloatRect, b: FloatRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

const layoutPropsKeys = [
  'rect',
  'onRectChange',
  'layoutRef',
  'onTitleDoubleClick',
  'minSize',
  'maxSize',
  'draggable',
  'resizable',
] as const satisfies readonly (keyof AgentChatViewInternalProps)[]

type LayoutProps = Pick<AgentChatViewInternalProps, typeof layoutPropsKeys[number]>

interface GripProps {
  handle: PanelTransform['handle']
  label: string
  rect: FloatRect
  onTransform: (transform: PanelTransform, phase: GesturePhase) => void
  onDoubleClick?: () => void
  children?: ReactNode
}

const sharedGripPropsKeys = ['rect', 'onTransform'] as const satisfies readonly (keyof GripProps)[]
type SharedGripProps = Pick<GripProps, typeof sharedGripPropsKeys[number]>

/**
 * Constrain the owner's rectangle for display and discard previews when the panel closes.
 * @param props - Controlled layout, constraints and enabled grips.
 * @returns Container ref, bounded panel style and bindings for each enabled grip.
 */
export function usePanelLayout(props: LayoutProps) {
  const { rect, onRectChange, layoutRef, draggable, resizable } = props
  const handles = resizeHandles(resizable)
  const [preview, setPreview] = useState<Preview>()
  const [containerSize, setContainerSize] = useState<Size>({ width: 0, height: 0 })

  // Measure before first paint. Both gesture limits and the displayed position use these bounds.
  const containerRef = useCallback(function observeContainer(container: HTMLDivElement) {
    const measure = (): void => {
      setContainerSize({ width: container.clientWidth, height: container.clientHeight })
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => {
      observer.disconnect()
    }
  }, [])

  const bounded = clampRect(rect, containerSize, props)
  if (preview) {
    const enabled = preview.handle === 'move' ? draggable : handles.includes(preview.handle)
    if (!enabled || !sameRect(preview.start, bounded)) setPreview(undefined)
  }

  function updateRect(transform: PanelTransform, phase: GesturePhase): void {
    if (!containerSize.width || !containerSize.height) return
    // Ignore late events after a controlled update or the loss of a grip.
    if (phase !== 'start' && preview?.start !== transform.start) return
    if (phase === 'cancel') {
      setPreview(undefined)
      return
    }

    const next = transformRect(transform, containerSize, props)
    if (phase === 'commit') {
      setPreview(undefined)
      if (!sameRect(next, transform.start)) onRectChange?.(next, transform.start)
      return
    }
    setPreview({ handle: transform.handle, start: transform.start, rect: next })
  }

  const displayRect = preview ? clampRect(preview.rect, containerSize, props) : bounded
  const layout = { containerSize, displayRect }
  useImperativeHandle(layoutRef, () => layout, [layout])
  const { x, y, width, height } = displayRect
  const gripProps: SharedGripProps = { rect: displayRect, onTransform: updateRect }

  return {
    layout,
    containerRef,
    onTitleDoubleClick: () => {
      props.onTitleDoubleClick?.(layout)
    },
    panelStyle: { left: x, top: y, width, height },
    resizeHandles: handles,
    gripProps,
  }
}

/**
 * Start each pointer or keyboard gesture from the displayed rectangle.
 * @param props - The handle, its accessible label and the panel's gesture bindings.
 * @returns A focusable move or resize handle.
 */
export function Grip({ handle, label, rect, onTransform, onDoubleClick, children }: GripProps) {
  const startRectRef = useRef(rect)
  const bind = useDrag(({ first, last, canceled, movement: [dx, dy], event }) => {
    if (event.type.startsWith('key')) {
      event.preventDefault()
      event.stopPropagation()
    }

    if (first) startRectRef.current = rect

    // The gesture library also marks native cancellation and capture loss as the last event.
    const interrupted = canceled || event.type.endsWith('cancel') || event.type === 'lostpointercapture'
    let phase: GesturePhase = 'preview'
    if (interrupted) phase = 'cancel'
    else if (last) phase = 'commit'
    else if (first) phase = 'start'
    onTransform({ start: startRectRef.current, handle, dx, dy }, phase)
  })

  return (
    <div
      {...bind()}
      onDoubleClick={onDoubleClick}
      className={handle === 'move' ? css.drag : css.grip}
      data-handle={handle}
      tabIndex={0}
      role="group"
      aria-label={label}
      aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
    >
      {children}
    </div>
  )
}
