/** Free-floating draggable and 8-way resizable embedded Agent Chat window. */
import { forwardRef } from 'react'
import clsx from 'clsx'
import { WINDOW_RESIZE_EDGES } from '../core/layout-math.ts'
import { useWindowGeometry } from '../core/pointer-gesture.ts'
import { useChatSurface } from '../core/use-chat-surface.ts'
import type { AgentChatController, AgentChatWindowProps } from '../core/types.ts'
import { ChatBody } from './ChatBody.tsx'
import { ChatHeader } from './ChatHeader.tsx'
import { ResizeHandles } from './ResizeHandles.tsx'
import css from './chat.module.css'

/**
 * Render a free-floating embedded Agent Chat window inside a positioned business container.
 * Hidden by default on mount; opens via `ref.current.open()` or implicitly on `ref.current.send()`.
 */
export const AgentChatWindow = forwardRef<AgentChatController, AgentChatWindowProps>(
  function AgentChatWindow(
    {
      sessionId,
      title,
      labels,
      initialSize,
      persistenceKey,
      readyTimeoutMs,
      className,
    },
    ref,
  ) {
    const surface = useChatSurface({ ref, sessionId, readyTimeoutMs, labels })
    const geometry = useWindowGeometry({
      visible: surface.visible,
      initialSize,
      persistenceKey,
    })

    if (!surface.visible) return null

    const surfaceStyle = {
      left: `${geometry.rect.x}px`,
      top: `${geometry.rect.y}px`,
      width: `${geometry.rect.width}px`,
      height: `${geometry.rect.height}px`,
    }

    return (
      <section
        ref={geometry.surfaceRef}
        role="region"
        aria-label={title}
        data-agent-chat-window=""
        className={clsx(css.window, geometry.interacting && css.interacting, className)}
        style={surfaceStyle}
      >
        <ChatHeader
          title={title}
          labels={surface.labels}
          canOpenFull={surface.canOpenFull}
          onOpenFull={surface.openFull}
          onHide={surface.hide}
          draggable
          onDragPointerDown={geometry.onMovePointerDown}
          onDragPointerMove={geometry.onPointerMove}
          onDragPointerEnd={geometry.onPointerEnd}
          onDragKeyDown={geometry.onMoveKeyDown}
        />
        <ChatBody
          status={surface.bodyStatus}
          labels={surface.labels}
          portalRef={surface.portalRef}
          onRetry={surface.retry}
        />
        <ResizeHandles
          edges={WINDOW_RESIZE_EDGES}
          label={surface.labels.resize}
          onPointerDown={geometry.onResizePointerDown}
          onPointerMove={geometry.onPointerMove}
          onPointerEnd={geometry.onPointerEnd}
          onKeyDown={geometry.onResizeKeyDown}
        />
      </section>
    )
  },
)
