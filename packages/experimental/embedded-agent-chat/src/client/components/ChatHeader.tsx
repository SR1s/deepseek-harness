/** Shared header bar for embedded Window and Dock chat surfaces. */
import clsx from 'clsx'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { AgentChatLabels } from '../core/types.ts'
import css from './chat.module.css'

/** Props for {@link ChatHeader}. */
export interface ChatHeaderProps {
  readonly title: string
  readonly labels: AgentChatLabels
  readonly canOpenFull: boolean
  readonly onOpenFull: () => void
  readonly onHide: () => void
  readonly draggable?: boolean | undefined
  readonly onDragPointerDown?: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined
  readonly onDragPointerMove?: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined
  readonly onDragPointerEnd?: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined
  readonly onDragKeyDown?: ((event: ReactKeyboardEvent<HTMLElement>) => void) | undefined
}

/**
 * Render the embedded chat header with title, optional move affordance, full-view jump, and hide control.
 * @param props - Header state and action bindings.
 * @returns Header element.
 */
export function ChatHeader({
  title,
  labels,
  canOpenFull,
  onOpenFull,
  onHide,
  draggable = false,
  onDragPointerDown,
  onDragPointerMove,
  onDragPointerEnd,
  onDragKeyDown,
}: ChatHeaderProps) {
  return (
    <header
      className={clsx(css.header, draggable && css.headerDraggable, draggable && css.dragHandle)}
      tabIndex={draggable ? 0 : undefined}
      aria-label={draggable ? labels.move : undefined}
      onPointerDown={draggable ? onDragPointerDown : undefined}
      onPointerMove={draggable ? onDragPointerMove : undefined}
      onPointerUp={draggable ? onDragPointerEnd : undefined}
      onPointerCancel={draggable ? onDragPointerEnd : undefined}
      onLostPointerCapture={draggable ? onDragPointerEnd : undefined}
      onKeyDown={draggable ? onDragKeyDown : undefined}
    >
      <h2 className={css.title} title={title}>{title}</h2>
      <div className={css.headerActions}>
        {canOpenFull && (
          <button
            type="button"
            className={css.actionButton}
            aria-label={labels.openFull}
            onClick={onOpenFull}
          >
            {labels.openFull}
          </button>
        )}
        <button
          type="button"
          className={css.actionButton}
          aria-label={labels.hide}
          onClick={onHide}
        >
          {labels.hide}
        </button>
      </div>
    </header>
  )
}
