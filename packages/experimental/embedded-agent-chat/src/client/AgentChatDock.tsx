/** A bottom entry and independently owned Session conversation anchored above it. */
import { forwardRef } from 'react'
import { ChatPanel } from './ChatPanel.tsx'
import { dockEdges, usePanelGeometry } from './geometry.ts'
import { chatLabels } from './labels.ts'
import type { AgentChatController, AgentChatViewProps } from './types.ts'
import { useChatView } from './useChatView.ts'
import css from './chat.module.css'

const initialDockSize = { width: 560, height: 660 }

/**
 * Mount a bottom entry that expands into a docked conversation.
 * @param props - controlled Session, ref, and presentation options.
 * @returns the Dock entry and its panel while expanded.
 */
export const AgentChatDock = forwardRef<AgentChatController, Omit<AgentChatViewProps, 'ref'>>(
  function AgentChatDock(props, ref) {
    const view = useChatView({ ref, sessionId: props.sessionId })
    const { measureRef, visual, gesture } = usePanelGeometry({
      layout: 'docked',
      initialSize: props.initialSize ?? initialDockSize,
      persistenceKey: props.persistenceKey,
    })
    const labels = chatLabels(props.labels)
    const style =
      visual === undefined
        ? { right: 0, bottom: 0 }
        : {
          right: 0,
          bottom: 0,
          width: visual.width,
          height: visual.height,
        }
    const edges = dockEdges.map(edge => (
      <button
        type="button"
        key={edge}
        className={css.resize}
        data-edge={edge}
        aria-label={labels.resize}
        {...gesture(edge)}
      />
    ))

    return (
      <div className={css.dock}>
        <button
          type="button"
          className={css.entry}
          aria-label={view.visible ? labels.hide : labels.expand}
          aria-expanded={view.visible}
          onClick={view.visible ? view.hide : view.open}
        >
          {props.icon}
          {props.title}
        </button>
        {view.visible && (
          <div className={css.dockSurface} ref={measureRef}>
            <ChatPanel
              view={view}
              labels={labels}
              title={props.title}
              icon={props.icon}
              className={props.className}
              style={style}
            >
              {edges}
            </ChatPanel>
          </div>
        )}
      </div>
    )
  },
)
