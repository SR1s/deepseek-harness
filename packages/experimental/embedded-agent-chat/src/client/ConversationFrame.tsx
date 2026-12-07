import { useLayoutEffect, useRef } from 'react'
import type { useChatSession } from './session.ts'
import { useChatLayout } from './layout.ts'
import { englishChatLabels } from './locales.ts'
import type { AgentChatProps } from './AgentChatWindow.tsx'
import css from './surface.module.css'

/** Render the Instance's controls and destination for the renderer-owned Conversation.
 * @param input - panel props, connection bindings and anchor behavior.
 * @returns The expanded frame, or an empty render while hidden.
 */
export function ConversationFrame({ props, chat, docked }: {
  props: AgentChatProps
  chat: ReturnType<typeof useChatSession>
  docked: boolean
}) {
  const { title, labels = englishChatLabels, icon, sessionId, initialSize, persistenceKey, className } = props
  const frame = useRef<HTMLDivElement>(null)
  const outlet = useRef<HTMLDivElement>(null)
  const layout = useChatLayout(frame, chat.open, docked, initialSize, persistenceKey)
  const reference = chat.connection?.kind === 'ready' ? chat.connection.reference : undefined

  useLayoutEffect(() => {
    if (!chat.open || reference === undefined || outlet.current === null) return
    return chat.generation?.place({
      reference, element: outlet.current, occupied: <p role="status">{labels.occupied}</p>,
      unavailable: <p role="status">{labels.failed}</p>,
    })
  }, [chat.open, chat.generation, reference, labels.occupied, labels.failed])

  if (!chat.open) return null
  const message = chat.generation === undefined ? labels.unavailable
    : sessionId === null ? labels.noSession
      : chat.connection?.kind === 'failed' ? labels.failed
        : reference === undefined ? labels.loading : undefined

  return <section className={className ? `${css.frame} ${className}` : css.frame}
    aria-label={title} ref={frame} style={layout.style}>
    <header className={css.header}>
      {!docked && <button type="button" aria-label={labels.move} className={css.move} {...layout.controls('move')}>⠿</button>}
      {icon}<span className={css.title}>{title}</span>
      {reference !== undefined && <button type="button" onClick={chat.navigate} aria-label={labels.openFull}>↗</button>}
      <button type="button" aria-label={labels.hide} onClick={chat.hide}>−</button>
    </header>
    {chat.navigationFailed && <p role="alert">{labels.navigationFailed}</p>}
    {message !== undefined && <p role="status">{message}</p>}
    <div ref={outlet} className={css.content} />
    {layout.edges.map(edge => (
      <button key={edge} type="button" aria-label={labels.resize} data-edge={edge} className={css.resize}
        {...layout.controls(edge)} />
    ))}
  </section>
}
