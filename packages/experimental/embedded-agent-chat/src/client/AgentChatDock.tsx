import { forwardRef } from 'react'
import type { AgentChatProps } from './AgentChatWindow.tsx'
import { ConversationFrame } from './ConversationFrame.tsx'
import { useChatSession, type AgentChatController } from './session.ts'
import css from './surface.module.css'

/** A persistent entry with a conversation that expands above the bottom bar. */
export const AgentChatDock = forwardRef<AgentChatController, AgentChatProps>(function AgentChatDock(props, ref) {
  const chat = useChatSession(props.sessionId, ref)
  return <div className={css.dock}>
    <button type="button" className={css.entry} aria-expanded={chat.open} onClick={chat.toggle}>
      {props.icon}{props.title}
    </button>
    <ConversationFrame props={props} chat={chat} docked />
  </div>
})
