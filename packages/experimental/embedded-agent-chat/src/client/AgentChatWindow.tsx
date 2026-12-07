import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { forwardRef, type ReactNode } from 'react'
import { type AgentChatController, useChatSession } from './session.ts'
import { type AgentChatLabels } from './locales.ts'
import css from './surface.module.css'

import { ConversationFrame } from './ConversationFrame.tsx'

/** Target Session and presentation options for one surface. */
export interface AgentChatProps {
  sessionId: SessionId | null
  title: string
  labels?: AgentChatLabels
  icon?: ReactNode
  persistenceKey?: string
  initialSize?: { width: number; height: number }
  className?: string
}

/** A floating conversation anchored to its containing business panel. */
export const AgentChatWindow = forwardRef<AgentChatController, AgentChatProps>(function AgentChatWindow(props, ref) {
  const chat = useChatSession(props.sessionId, ref)
  return <div className={css.windowAnchor}>
    <ConversationFrame props={props} chat={chat} docked={false} />
  </div>
})
