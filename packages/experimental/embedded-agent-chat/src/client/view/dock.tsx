/** Bottom-anchored conversation and its persistent entry. */
import { forwardRef, useId } from 'react'
import type { AgentChatController, AgentChatProps } from '../types.ts'
import { ChatPanel, useChat } from './panel.tsx'
import { useFrame } from './geometry.ts'
import css from './surfaces.module.css'

const dockEdges = ['n', 'w', 'nw'] as const

/**
 * Provide a persistent entry for a locally anchored conversation.
 * @param props - controlled Session, title, optional geometry and controller ref.
 * @returns the Dock entry and, when expanded, its conversation above the entry.
 */
export const AgentChatDock = forwardRef<AgentChatController, AgentChatProps>(function AgentChatDock(props, ref) {
  const chat = useChat(ref, props.sessionId)
  const frame = useFrame('dock', chat.shown, props)
  const titleId = useId()
  const panelId = useId()
  const toggle = chat.shown ? chat.hide : chat.open

  return (
    <div ref={frame.element} className={css.dock} data-agent-chat-dock="">
      <button type="button" className={css.entry} aria-expanded={chat.shown} aria-controls={chat.shown ? panelId : undefined}
        onClick={toggle}>{props.title}</button>
      {chat.shown && (
        <section id={panelId} className={css.anchored} style={frame.style} aria-labelledby={titleId}>
          <ChatPanel chat={chat} title={props.title} titleId={titleId} />
          {dockEdges.map(edge => <button type="button" className={css.resize} key={edge} data-edge={edge}
            tabIndex={edge === 'nw' ? 0 : -1} aria-label={chat.labels.resize}
            title={chat.labels.resize} {...frame.resize(edge)} />)}
        </section>
      )}
    </div>
  )
})
