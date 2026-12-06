/** Public v2 types for Embedded Agent Chat components and controllers. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Delivery mode for programmatic prompt submission. */
export type ChatSendDelivery = 'queue' | 'steer'

/** Input accepted by {@link AgentChatController.send}. */
export interface ChatSendInput {
  /** Plain text prompt submitted through DSH's official Session admission path. */
  readonly text: string
  /** Whether to queue behind or steer an active turn; defaults to `'queue'`. */
  readonly delivery?: ChatSendDelivery | undefined
  /** Cancels only this call without tearing down shared session preparation. */
  readonly signal?: AbortSignal | undefined
}

/** Exhaustive failure codes returned by {@link AgentChatController.send}. */
export type ChatSendFailureCode =
  | 'no-session'
  | 'invalid-message'
  | 'unavailable'
  | 'not-ready'
  | 'timeout'
  | 'cancelled'
  | 'rejected'
  | 'transport'

/** Outcome returned by {@link AgentChatController.send}. */
export type ChatSendResult =
  | {
    readonly ok: true
    readonly status: 'accepted'
    readonly sessionId: SessionId
  }
  | {
    readonly ok: false
    readonly code: ChatSendFailureCode
    readonly sessionId: SessionId | null
    readonly error?: unknown
  }

/** Imperative controller exposed through the component `ref` for one mounted chat instance. */
export interface AgentChatController {
  /** Show the conversation surface and acquire or reuse its Session reference. */
  open(): void
  /** Hide the conversation surface and unmount the official editor while retaining the Session reference. */
  hide(): void
  /** Implicitly open the surface, capture the current target Session, and submit one text prompt. */
  send(input: ChatSendInput): Promise<ChatSendResult>
}

/** Initial dimensions in CSS pixels for an embedded chat surface. */
export interface AgentChatSize {
  readonly width: number
  readonly height: number
}

/** Localized UI copy used by embedded chat chrome and status notices. */
export interface AgentChatLabels {
  readonly hide: string
  readonly expand: string
  readonly openFull: string
  readonly attaching: string
  readonly noSession: string
  readonly unavailable: string
  readonly sessionError: string
  readonly occupied: string
  readonly retry: string
  readonly move: string
  readonly resize: string
}

/** Common props shared by {@link AgentChatWindow} and {@link AgentChatDock}. */
export interface AgentChatSurfaceProps {
  /** Bound DSH Session identity; `null` or `undefined` clears the current binding. */
  readonly sessionId?: SessionId | null | undefined
  /** Caller-owned surface title. */
  readonly title: string
  /** Optional localized label overrides; omitted entries use the active locale dictionary. */
  readonly labels?: Partial<AgentChatLabels> | undefined
  /** Preferred dimensions when no persisted layout exists for `persistenceKey`. */
  readonly initialSize?: AgentChatSize | undefined
  /** Optional localStorage key namespace for layout geometry persistence. */
  readonly persistenceKey?: string | undefined
  /** Maximum time in milliseconds `send()` waits for a Session reference to become ready; defaults to 15000. */
  readonly readyTimeoutMs?: number | undefined
  /** Optional additional class name applied to the outer surface element. */
  readonly className?: string | undefined
}

/** Props for the free-floating draggable and resizable {@link AgentChatWindow}. */
export interface AgentChatWindowProps extends AgentChatSurfaceProps {}

/** Props for the bottom-anchored expandable {@link AgentChatDock}. */
export interface AgentChatDockProps extends AgentChatSurfaceProps {}
