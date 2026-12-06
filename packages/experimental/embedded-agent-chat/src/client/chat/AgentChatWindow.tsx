/** Movable floating conversation Window. */
import { forwardRef, useId } from 'react'
import { ConversationBody, useConversation } from './conversation.tsx'
import { useGeometry } from './use-geometry.ts'
import type { AgentChatController, AgentChatProps } from './types.ts'
import css from './chat.module.css'

/** Floating conversation that can be moved and resized within its positioned parent. */
export const AgentChatWindow = forwardRef<AgentChatController, AgentChatProps>(function AgentChatWindow(props, ref) {
  const conversation = useConversation(props, ref)
  const layout = useGeometry(props, 'window', conversation.open)
  const titleId = useId()
  if (!conversation.open) return null
  return (
    <section
      ref={layout.panel}
      className={css.window}
      style={layout.style}
      aria-labelledby={titleId}
      data-agent-chat-window=""
    >
      <header className={css.header}>
        <button
          type="button"
          className={css.move}
          aria-label={conversation.labels.move}
          title={conversation.labels.move}
          {...layout.controls('move')}
        >
          {props.title}
        </button>
        <h2 className={css.visuallyHidden} id={titleId}>
          {props.title}
        </h2>
        {conversation.canNavigate ? (
          <button type="button" onClick={conversation.openFull}>
            {conversation.labels.openFull}
          </button>
        ) : null}
        <button type="button" onClick={conversation.hide}>
          {conversation.labels.hide}
        </button>
      </header>
      {conversation.navigationFailed ? (
        <p role="alert" className={css.feedback}>
          {conversation.labels.navigationFailed}
        </p>
      ) : null}
      <ConversationBody {...conversation} />
      {layout.edges.map(edge => (
        <button
          type="button"
          key={edge}
          className={css.resize}
          data-edge={edge}
          aria-label={conversation.labels.resize}
          title={conversation.labels.resize}
          {...layout.controls(edge)}
        />
      ))}
    </section>
  )
})
