/** Floating panel layout for pointer and keyboard gestures. */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useDrag } from '@use-gesture/react'
import type { FloatRect, Size } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import { clampRect, initialRect, layoutControls, saveRect, transformRect, type PanelTransform } from './layout.ts'
import type { AgentChatViewProps } from './props.ts'
import css from './panel.module.css'

type GesturePhase = 'preview' | 'commit' | 'cancel'

/**
 * Keep the panel layout across collapses and Session changes.
 * @param props - Visibility, layout constraints, interaction options and persistence namespace.
 * @returns Container ref, bounded panel style and bindings for each enabled grip.
 */
export function useFloatingLayout(props: AgentChatViewProps) {
  const { open } = props
  const { resizeHandles, storageKey } = layoutControls(props)
  const [layout, setLayout] = useState(() => ({ storageKey, rect: initialRect(props, storageKey) }))
  const [containerSize, setContainerSize] = useState<Size>()
  const containerRef = useRef<HTMLDivElement>(null)

  // Switch layouts before the previous namespace's rectangle can reach the DOM.
  if (layout.storageKey !== storageKey) {
    setLayout({ storageKey, rect: initialRect(props, storageKey) })
  }

  // Each open mounts a new container. Measure it before paint and disconnect on collapse.
  useLayoutEffect(
    function observeContainer() {
      const container = containerRef.current
      if (!container) return

      const measure = (): void => {
        setContainerSize({ width: container.clientWidth, height: container.clientHeight })
      }

      measure()
      const observer = new ResizeObserver(measure)
      observer.observe(container)
      return () => {
        observer.disconnect()
      }
    },
    [open],
  )

  function updateRect(transform: PanelTransform, phase: GesturePhase): void {
    if (phase === 'cancel') {
      setLayout({ storageKey, rect: transform.start })
      return
    }
    if (!containerSize?.width || !containerSize.height) return

    const rect = transformRect(transform, containerSize, props)
    setLayout({ storageKey, rect })
    if (phase === 'commit') saveRect(storageKey, rect)
  }

  const rect = containerSize ? clampRect(layout.rect, containerSize, props) : layout.rect
  const { x, y, width, height } = rect

  return {
    containerRef,
    panelStyle: { left: x, top: y, width, height },
    resizeHandles,
    gripProps: { rect, onTransform: updateRect },
  }
}

/**
 * Start each pointer or keyboard gesture from the displayed rectangle.
 * @param props - The handle, its accessible label and the panel's gesture bindings.
 * @returns A focusable move or resize handle.
 */
export function Grip({
  handle,
  label,
  rect,
  onTransform,
  children,
}: {
  handle: PanelTransform['handle']
  label: string
  rect: FloatRect
  onTransform: (transform: PanelTransform, phase: GesturePhase) => void
  children?: ReactNode
}) {
  const startRectRef = useRef(rect)
  const bind = useDrag(({ first, last, canceled, movement: [dx, dy], event }) => {
    if (event.type.startsWith('key')) {
      event.preventDefault()
      event.stopPropagation()
    }

    if (first) startRectRef.current = rect

    // The gesture library also marks native cancellation and capture loss as the last event.
    const interrupted = canceled || event.type.endsWith('cancel') || event.type === 'lostpointercapture'
    const phase = interrupted ? 'cancel' : last ? 'commit' : 'preview'
    onTransform({ start: startRectRef.current, handle, dx, dy }, phase)
  })

  return (
    <div
      {...bind()}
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
