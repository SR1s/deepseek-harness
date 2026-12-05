/** Public controls and submission results for one mounted chat surface. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Submit ordinary text to the selected Session. */
export interface ChatSendInput {
  readonly text: string
  /** Queue a follow-up by default or steer the active turn. */
  readonly delivery?: 'queue' | 'steer'
  /** Cancel this call while it waits to submit. */
  readonly signal?: AbortSignal
}

/** Host admission or the reason this call could not confirm admission. */
export type ChatSendResult =
  | { readonly ok: true; readonly status: 'accepted'; readonly sessionId: SessionId }
  | {
    readonly ok: false
    readonly code: 'no-session' | 'invalid-message' | 'unavailable' | 'not-ready'
        | 'timeout' | 'cancelled' | 'rejected' | 'transport'
    readonly sessionId: SessionId | null
    readonly error?: unknown
  }

/** Imperative operations for one mounted Window or Dock. */
export interface AgentChatController {
  /** Show the chat and acquire its selected Session as needed. */
  open(): void
  /** Hide the chat and unmount its composer while retaining its Session. */
  hide(): void
  /**
   * Show the chat and submit once to the target captured by this call.
   * @param input - message text, delivery and optional cancellation.
   * @returns the Host admission result, independent of model completion.
   */
  send(input: ChatSendInput): Promise<ChatSendResult>
}

/** Props shared by the Window and Dock. */
export interface AgentChatProps {
  /** The exact Session selected by the caller, or null while none is selected. */
  readonly sessionId: SessionId | null
  readonly title: string
  /** Preferred size in CSS pixels when no saved geometry exists. */
  readonly initialSize?: { readonly width: number; readonly height: number }
  /** Optional localStorage key for the surface's geometry. */
  readonly persistenceKey?: string
}
