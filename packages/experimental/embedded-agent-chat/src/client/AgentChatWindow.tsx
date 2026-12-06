/** A floating Session conversation within a positioned business container. */
import { forwardRef } from 'react'
import { ChatPanel } from './ChatPanel.tsx'
import { usePanelGeometry, windowEdges } from './geometry.ts'
import { chatLabels } from './labels.ts'
import type { AgentChatController, AgentChatViewProps } from './types.ts'
import { useChatView } from './useChatView.ts'
import css from './chat.module.css'

const initialWindowSize = { width: 560, height: 600 }

/**
 * Mount a hidden-by-default, independently owned Session view.
 * @param props - controlled Session, ref, and presentation options.
 * @returns the positioned Window when opened.
 */
export const AgentChatWindow = forwardRef<AgentChatController, Omit<AgentChatViewProps, 'ref'>>(
  function AgentChatWindow(props, ref) {
    const view = useChatView({ ref, sessionId: props.sessionId })
    const { measureRef, visual, gesture } = usePanelGeometry({
      layout: 'floating',
      initialSize: props.initialSize ?? initialWindowSize,
      persistenceKey: props.persistenceKey,
    })
    const labels = chatLabels(props.labels)
    if (!view.visible) return null
    const style =
      visual === undefined ? {} : { left: visual.x, top: visual.y, width: visual.width, height: visual.height }
    const moveHandle = (
      <button type="button" className={css.move} aria-label={labels.move} title={labels.move} {...gesture('move')}>
        ⠿
      </button>
    )
    const edges = windowEdges.map(edge => (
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
      <div className={css.surface} ref={measureRef}>
        <ChatPanel
          view={view}
          labels={labels}
          title={props.title}
          icon={props.icon}
          className={props.className}
          style={style}
          moveHandle={moveHandle}
        >
          {edges}
        </ChatPanel>
      </div>
    )
  },
)
