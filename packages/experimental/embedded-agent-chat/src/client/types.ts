/** Public controls and presentation inputs for an embedded DSH Session. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ReactNode, Ref } from 'react'

/** One plain-text submission to the Session selected by the component. */
export interface ChatSendInput {
  readonly text: string
  /** Queue a turn by default, or steer the active turn. */
  readonly delivery?: 'queue' | 'steer'
  /** Cancels this call while it waits to dispatch. */
  readonly signal?: AbortSignal
}

/** The Host's acceptance receipt, or the reason the call did not obtain one. */
export type ChatSendResult =
  | { ok: true; status: 'accepted'; sessionId: SessionId }
  | {
    ok: false
    code:
        | 'no-session'
        | 'invalid-message'
        | 'unavailable'
        | 'not-ready'
        | 'timeout'
        | 'cancelled'
        | 'rejected'
        | 'transport'
    sessionId: SessionId | null
    error?: unknown
  }

/** Controls the visibility and submission of one mounted Window or Dock. */
export interface AgentChatController {
  /** Show the selected Session or its current connection status. */
  open(): void
  /** Hide the view and unmount its editor while retaining the Session. */
  hide(): void
  /**
   * Open the view and dispatch one prompt to its current Session.
   * @param input - prompt text, delivery, and optional pre-dispatch cancellation.
   * @returns a receipt for Host admission or a failure for the captured target.
   */
  send(input: ChatSendInput): Promise<ChatSendResult>
}

/** Business-owned overrides for embedded view controls and feedback. */
export interface AgentChatLabels {
  hide: string
  expand: string
  openFull: string
  unavailable: string
  noSession: string
  attaching: string
  sessionError: string
  retry: string
  openFullError: string
  move: string
  resize: string
  composerBusy: string
}

/** View placement and the one business-selected Session. */
export interface AgentChatViewProps {
  readonly ref?: Ref<AgentChatController>
  /** The target for this mount, or null when the business has no selection. */
  readonly sessionId: SessionId | null
  readonly title: string
  readonly labels?: Partial<AgentChatLabels>
  readonly icon?: ReactNode
  readonly className?: string
  readonly initialSize?: { readonly width: number; readonly height: number }
  /** Opt-in layout persistence for this view. Session selection remains controlled by props. */
  readonly persistenceKey?: string
}
