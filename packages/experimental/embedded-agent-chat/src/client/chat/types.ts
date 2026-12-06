/** Inputs and submission receipts for one mounted Embedded Agent Chat. */

/** Plain text and optional delivery and cancellation settings. */
export interface ChatSendInput {
  readonly text: string
  readonly delivery?: 'queue' | 'steer'
  readonly signal?: AbortSignal
}

/** The Host's acceptance or the reason the submission did not return acceptance. */
export type ChatSendResult =
  | { readonly ok: true; readonly status: 'accepted'; readonly sessionId: string }
  | {
    readonly ok: false
    readonly code:
        | 'no-session'
        | 'invalid-message'
        | 'unavailable'
        | 'not-ready'
        | 'timeout'
        | 'cancelled'
        | 'rejected'
        | 'transport'
    readonly sessionId: string | null
    readonly error?: unknown
  }

/** Imperative operations for one mounted Window or Dock. */
export interface AgentChatController {
  /** Reveal the conversation even if its runtime is unavailable. */
  open(): void
  /** Hide the conversation and keep its current Session reference. */
  hide(): void
  /**
   * Reveal the conversation and submit one prompt to the Session selected at invocation.
   * @param input - Text and delivery options. Cancellation applies while waiting to dispatch.
   * @returns The Host's acceptance or a failed submission result.
   */
  send(input: ChatSendInput): Promise<ChatSendResult>
}

/** Localized chrome and feedback supplied by the embedding business. */
export interface AgentChatLabels {
  readonly hide: string
  readonly move: string
  readonly resize: string
  readonly connecting: string
  readonly noSession: string
  readonly unavailable: string
  readonly notReady: string
  readonly composerInUse: string
  readonly openFull: string
  readonly navigationFailed: string
}

/** Shared business inputs for independently mounted Window and Dock instances. */
export interface AgentChatProps {
  /** The only source of the bound Session. */
  readonly sessionId: string | null
  readonly title: string
  readonly labels?: AgentChatLabels
  /** Restore and save geometry under this local-storage key. */
  readonly persistenceKey?: string
  readonly initialSize?: { readonly width: number; readonly height: number }
}
