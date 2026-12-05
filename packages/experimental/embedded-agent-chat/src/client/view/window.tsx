/** Floating conversation surface for one controlled Session. */
import { forwardRef, useId } from 'react'
import type { AgentChatController, AgentChatProps } from '../types.ts'
import { ChatPanel, useChat } from './panel.tsx'
import { resizeEdges, useFrame } from './geometry.ts'
import css from './surfaces.module.css'

/**
 * Open a movable, resizable conversation within the positioned parent.
 * @param props - controlled Session, title, optional geometry and controller ref.
 * @returns the floating Window when opened.
 */
export const AgentChatWindow = forwardRef<AgentChatController, AgentChatProps>(function AgentChatWindow(props, ref) {
  const chat = useChat(ref, props.sessionId)
  const frame = useFrame('window', chat.shown, props)
  const titleId = useId()
  if (!chat.shown) return null

  return (
    <section ref={frame.element} className={css.window} style={frame.style}
      aria-labelledby={titleId} data-agent-chat-window="">
      <ChatPanel chat={chat} title={props.title} titleId={titleId}
        move={<button type="button" className={css.move} {...frame.move}
          aria-label={chat.labels.move} title={chat.labels.move}><span aria-hidden="true">⠿</span></button>} />
      {resizeEdges.map(edge => <button type="button" className={css.resize} key={edge} data-edge={edge}
        tabIndex={edge === 'se' ? 0 : -1} aria-label={chat.labels.resize} title={chat.labels.resize} {...frame.resize(edge)} />)}
    </section>
  )
})
