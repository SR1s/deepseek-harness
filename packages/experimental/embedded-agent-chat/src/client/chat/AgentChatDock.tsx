/** Bottom-anchored conversation Dock. */
import { forwardRef, useId, useRef } from 'react'
import { ConversationBody, useConversation } from './conversation.tsx'
import { useGeometry } from './use-geometry.ts'
import type { AgentChatController, AgentChatProps } from './types.ts'
import css from './chat.module.css'

/** Bottom-row entrance with a conversation that expands toward the top of its container. */
export const AgentChatDock = forwardRef<AgentChatController, AgentChatProps>(function AgentChatDock(props, ref) {
  const conversation = useConversation(props, ref)
  const layout = useGeometry(props, 'dock', conversation.open)
  const titleId = useId()
  const panelId = useId()
  const entry = useRef<HTMLButtonElement>(null)
  return (
    <div className={css.dock} data-agent-chat-dock="">
      <button
        ref={entry}
        type="button"
        aria-controls={panelId}
        aria-expanded={conversation.open}
        onClick={conversation.open ? conversation.hide : conversation.reveal}
      >
        {props.title}
      </button>
      {conversation.open ? (
        <section
          ref={layout.panel}
          className={css.anchored}
          style={layout.style}
          id={panelId}
          aria-labelledby={titleId}
        >
          <header className={css.header}>
            <h2 id={titleId}>{props.title}</h2>
            {conversation.canNavigate ? (
              <button type="button" onClick={conversation.openFull}>
                {conversation.labels.openFull}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                conversation.hide()
                entry.current?.focus()
              }}
            >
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
      ) : null}
    </div>
  )
})
