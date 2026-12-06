/** Shared body region rendering status/error panels or the official Conversation portal host. */
import type { ChatBodyStatus } from '../core/chat-session.ts'
import type { AgentChatLabels } from '../core/types.ts'
import css from './chat.module.css'

/** Props for {@link ChatBody}. */
export interface ChatBodyProps {
  readonly status: ChatBodyStatus
  readonly labels: AgentChatLabels
  readonly portalRef: (element: HTMLElement | null) => void
  readonly onRetry: () => void
}

/**
 * Render the embedded chat body for the current Session/Runtime state.
 * Mounts the official Conversation portal container only when the Session is ready.
 * @param props - Current body state, localized labels, portal host callback ref, and retry handler.
 * @returns Body region element.
 */
export function ChatBody({ status, labels, portalRef, onRetry }: ChatBodyProps) {
  return (
    <div className={css.body} data-agent-chat-body="" data-body-status={status}>
      {status === 'unavailable' && (
        <div className={css.statePanel}>
          <p className={css.statusMessage} role="alert">{labels.unavailable}</p>
        </div>
      )}
      {status === 'no-session' && (
        <div className={css.statePanel}>
          <p className={css.statusMessage} role="status">{labels.noSession}</p>
        </div>
      )}
      {status === 'attaching' && (
        <div className={css.statePanel}>
          <p className={css.statusMessage} role="status">{labels.attaching}</p>
        </div>
      )}
      {status === 'error' && (
        <div className={css.statePanel}>
          <p className={css.statusMessage} role="alert">{labels.sessionError}</p>
          <button type="button" className={css.retryButton} onClick={onRetry}>
            {labels.retry}
          </button>
        </div>
      )}
      {status === 'ready' && (
        <div ref={portalRef} className={css.portalHost} data-agent-chat-portal-host="" />
      )}
    </div>
  )
}
