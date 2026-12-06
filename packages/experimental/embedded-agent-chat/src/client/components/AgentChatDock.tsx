/** Bottom-anchored embedded Agent Chat entry with an upward-expanding resizable panel. */
import { forwardRef } from 'react'
import clsx from 'clsx'
import { DOCK_RESIZE_EDGES } from '../core/layout-math.ts'
import { useDockGeometry } from '../core/pointer-gesture.ts'
import { useChatSurface } from '../core/use-chat-surface.ts'
import type { AgentChatController, AgentChatDockProps } from '../core/types.ts'
import { ChatBody } from './ChatBody.tsx'
import { ChatHeader } from './ChatHeader.tsx'
import { ResizeHandles } from './ResizeHandles.tsx'
import css from './chat.module.css'

/**
 * Render a bottom-anchored chat launcher that expands an embedded conversation panel upward.
 * Owns its own Session reference and imperative controller independently of any sibling Window or Dock.
 * Hiding unmounts the official editor while retaining the launcher and Session reference.
 */
export const AgentChatDock = forwardRef<AgentChatController, AgentChatDockProps>(
  function AgentChatDock(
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
    const geometry = useDockGeometry({
      visible: surface.visible,
      initialSize,
      persistenceKey,
    })

    const panelStyle = {
      width: `${geometry.size.width}px`,
      height: `${geometry.size.height}px`,
    }

    return (
      <div
        ref={geometry.rootRef}
        data-agent-chat-dock=""
        data-expanded={surface.visible || undefined}
        className={clsx(css.dockRoot, geometry.interacting && css.interacting, className)}
      >
        {surface.visible && (
          <section
            role="region"
            aria-label={title}
            data-agent-chat-dock-panel=""
            className={css.dockPanel}
            style={panelStyle}
          >
            <ChatHeader
              title={title}
              labels={surface.labels}
              canOpenFull={surface.canOpenFull}
              onOpenFull={surface.openFull}
              onHide={surface.hide}
            />
            <ChatBody
              status={surface.bodyStatus}
              labels={surface.labels}
              portalRef={surface.portalRef}
              onRetry={surface.retry}
            />
            <ResizeHandles
              edges={DOCK_RESIZE_EDGES}
              label={surface.labels.resize}
              onPointerDown={geometry.onResizePointerDown}
              onPointerMove={geometry.onPointerMove}
              onPointerEnd={geometry.onPointerEnd}
              onKeyDown={geometry.onResizeKeyDown}
            />
          </section>
        )}
        <button
          type="button"
          className={css.dockLauncher}
          aria-expanded={surface.visible}
          title={surface.visible ? surface.labels.hide : surface.labels.expand}
          onClick={surface.visible ? surface.hide : surface.open}
        >
          {title}
        </button>
      </div>
    )
  },
)
