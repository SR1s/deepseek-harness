/** Shared directional resize handle elements for Window and Dock panels. */
import clsx from 'clsx'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { WindowResizeEdge } from '../core/layout-math.ts'
import css from './chat.module.css'

const EDGE_CLASSES: Readonly<Record<WindowResizeEdge, string | undefined>> = {
  n: css.resizeN,
  s: css.resizeS,
  e: css.resizeE,
  w: css.resizeW,
  ne: css.resizeNe,
  nw: css.resizeNw,
  se: css.resizeSe,
  sw: css.resizeSw,
}

/** Props for {@link ResizeHandles}. */
export interface ResizeHandlesProps<Edge extends WindowResizeEdge> {
  readonly edges: readonly Edge[]
  readonly label: string
  readonly onPointerDown: (edge: Edge, event: ReactPointerEvent<HTMLElement>) => void
  readonly onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onPointerEnd: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onKeyDown: (edge: Edge, event: ReactKeyboardEvent<HTMLElement>) => void
}

/**
 * Render keyboard- and pointer-operable resize handles for the given edge set.
 * @param props - Edge list, accessible label, and pointer/keyboard handlers.
 * @returns Fragment containing one separator handle per edge.
 */
export function ResizeHandles<Edge extends WindowResizeEdge>({
  edges,
  label,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
  onKeyDown,
}: ResizeHandlesProps<Edge>) {
  return (
    <>
      {edges.map(edge => (
        <div
          key={edge}
          role="separator"
          tabIndex={0}
          aria-label={label}
          data-edge={edge}
          className={clsx(css.resizeHandle, EDGE_CLASSES[edge])}
          onPointerDown={(event) => { onPointerDown(edge, event) }}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onLostPointerCapture={onPointerEnd}
          onKeyDown={(event) => { onKeyDown(edge, event) }}
        />
      ))}
    </>
  )
}
