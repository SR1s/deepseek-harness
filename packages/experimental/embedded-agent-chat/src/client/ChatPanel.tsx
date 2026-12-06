/** Common chrome around a visible, independently owned Conversation. */
import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { useChatView } from './useChatView.ts'
import type { AgentChatLabels } from './types.ts'
import type { ChatSession } from './session.ts'
import css from './chat.module.css'

interface PanelProps {
  view: ReturnType<typeof useChatView>
  labels: AgentChatLabels
  title: string
  icon?: ReactNode
  className?: string | undefined
  children?: ReactNode
  moveHandle?: ReactNode
  style: CSSProperties
}

function Conversation({ session, busy }: { session: ChatSession; busy: string }) {
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (container.current !== null) return session.attach(container.current, busy)
  }, [session, busy])
  return (
    <div className={css.content}>
      <div className={css.conversation} ref={container} />
    </div>
  )
}

function PanelBody({ view, labels }: Pick<PanelProps, 'view' | 'labels'>) {
  if (view.runtime === undefined)
    return (
      <p className={css.feedback} role="alert">
        {labels.unavailable}
      </p>
    )
  if (view.sessionId === null)
    return (
      <p className={css.feedback} role="status">
        {labels.noSession}
      </p>
    )
  if (view.view?.kind === 'error') {
    return (
      <div className={css.feedback}>
        <p role="alert">{labels.sessionError}</p>
        <button type="button" onClick={view.session?.retry}>
          {labels.retry}
        </button>
      </div>
    )
  }
  if (view.view?.kind === 'ready' && view.session !== undefined) {
    return <Conversation key={view.session.id} session={view.session} busy={labels.composerBusy} />
  }
  return (
    <p className={css.feedback} role="status">
      {labels.attaching}
    </p>
  )
}

/**
 * Render the header and status or Conversation shared by the two visible layouts.
 * @param props - view state, presentation values, and layout-specific controls.
 * @returns the visible chat panel.
 */
export function ChatPanel({ view, labels, title, icon, style, className, moveHandle, children }: PanelProps) {
  const [navigationFailed, setNavigationFailed] = useState(false)

  function openFull(): void {
    if (view.runtime === undefined || view.sessionId === null) return
    setNavigationFailed(false)
    try {
      view.runtime.openSession(view.sessionId)
      view.hide()
    } catch (_navigationFailure) {
      setNavigationFailed(true)
    }
  }

  return (
    <section aria-label={title} className={[css.panel, className].filter(Boolean).join(' ')} style={style}>
      <header className={css.header}>
        {moveHandle}
        {icon}
        <span className={css.title}>{title}</span>
        <button
          type="button"
          className={css.control}
          aria-label={labels.openFull}
          title={labels.openFull}
          onClick={openFull}
          disabled={view.view?.kind !== 'ready'}
        >
          <span className={css.openFullIcon} aria-hidden="true" />
        </button>
        <button type="button" className={css.control} aria-label={labels.hide} title={labels.hide} onClick={view.hide}>
          —
        </button>
      </header>
      {navigationFailed && (
        <p className={css.feedback} role="alert">
          {labels.openFullError}
        </p>
      )}
      <PanelBody view={view} labels={labels} />
      {children}
    </section>
  )
}
