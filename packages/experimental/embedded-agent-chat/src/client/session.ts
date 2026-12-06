/** Session reference and submission lifetime for one committed target. */
import type {
  SessionBinding,
  SessionReference,
  SessionRetainOptions,
} from '@deepseek-ai/dsh-api-session-controller/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatRuntime } from './runtime.ts'
import type { ChatSendInput, ChatSendResult } from './types.ts'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    /** A mounted, opened embedded Window or Dock. */
    embeddedAgentChat: unknown
  }
}

type Failure = Extract<ChatSendResult, { ok: false }>
type Ready = { kind: 'ready'; reference: SessionReference; binding: SessionBinding }
type Connection = Ready | { kind: 'idle' | 'connecting' } | { kind: 'error'; error: unknown }

const timeout = 15_000

function waitForReady(ready: Promise<Connection>, signal: AbortSignal): Promise<Connection | 'timeout' | 'cancelled'> {
  if (signal.aborted) return Promise.resolve('cancelled')
  return new Promise((resolve) => {
    const finish = (result: Connection | 'timeout' | 'cancelled') => {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      resolve(result)
    }
    const cancel = () => {
      finish('cancelled')
    }
    const timer = setTimeout(() => {
      finish('timeout')
    }, timeout)
    signal.addEventListener('abort', cancel, { once: true })
    void ready.then(finish)
  })
}

/** Own the reference shared by all pre-dispatch waits for this target. */
export class ChatSession {
  private readonly view = createSnapshotStore<Connection>({ kind: 'idle' })
  /**
   * Subscribe to attachment updates.
   * @param listener - callback for a change in connection state.
   * @returns the subscription disposer.
   */
  readonly subscribe = (listener: () => void): (() => void) => this.view.subscribe(listener)
  /**
   * Read the connection owned by this target.
   * @returns the current connection state.
   */
  readonly getSnapshot = (): Connection => this.view.getSnapshot()
  private readonly lifetime = new AbortController()
  private reference?: SessionReference
  private ready?: Promise<Connection>
  private unmountConversation?: () => void

  constructor(
    readonly runtime: ChatRuntime,
    readonly id: SessionId,
  ) {
    runtime.signal.addEventListener('abort', this.dispose, { once: true })
  }

  /**
   * Acquire the reference on the first visible use or send.
   * @returns the shared opening attempt for this captured target.
   */
  connect(): Promise<Connection> {
    if (this.ready !== undefined) return this.ready
    if (this.lifetime.signal.aborted || this.runtime.signal.aborted) return Promise.resolve({ kind: 'idle' })
    const options: SessionRetainOptions = {
      source: 'embeddedAgentChat',
      signal: this.lifetime.signal,
      facets: { conversation: true },
    }
    const opening = Promise.withResolvers<Connection>()
    this.ready = opening.promise
    this.view.set({ kind: 'connecting' })
    void this.retain(options).then(opening.resolve)
    return opening.promise
  }

  private async retain(options: SessionRetainOptions): Promise<Connection> {
    const retired = () => this.lifetime.signal.aborted
    let state: Connection
    try {
      const reference = this.runtime.sessions.retain(this.id, options)
      if (retired()) {
        reference.release()
        void reference.ready.catch((_cancelledOpening: unknown) => {
          // The synchronous retirement already released the reference.
        })
        return { kind: 'idle' }
      }
      this.reference = reference
      const binding = await reference.ready
      if (retired()) return { kind: 'idle' }
      const snapshot = binding.session.getSnapshot()
      state =
        snapshot.openState === 'open' && !snapshot.removed
          ? { kind: 'ready', reference, binding }
          : { kind: 'error', error: snapshot.openError }
    } catch (error) {
      if (retired()) return { kind: 'idle' }
      state = { kind: 'error', error }
    }
    this.view.set(state)
    return state
  }

  /** Discard a failed acquisition and retry opening the same Session. */
  retry = (): void => {
    if (this.view.getSnapshot().kind !== 'error') return
    this.release()
    delete this.ready
    void this.connect()
  }

  /**
   * Place an official Conversation while this view is visible.
   * @param container - DOM position owned by the view.
   * @param busy - localized feedback when another occurrence owns the Composer.
   * @returns a disposer that removes this occurrence.
   */
  attach(container: HTMLElement, busy: string): () => void {
    const connected = this.view.getSnapshot()
    if (connected.kind !== 'ready' || this.lifetime.signal.aborted) return () => {}
    const unmount = this.runtime.mountConversation(connected.reference, connected.binding, container, busy)
    this.unmountConversation = unmount
    return () => {
      if (this.unmountConversation !== unmount) return
      delete this.unmountConversation
      unmount()
    }
  }

  private release(): void {
    this.unmountConversation?.()
    delete this.unmountConversation
    const reference = this.reference
    delete this.reference
    reference?.release()
  }

  /** Cancel pre-dispatch waits and release the reference. */
  dispose = (): void => {
    this.runtime.signal.removeEventListener('abort', this.dispose)
    this.lifetime.abort()
    this.release()
  }

  /**
   * Submit once to the captured Session.
   * @param input - text, delivery mode, and optional pre-dispatch cancellation.
   * @returns the Host receipt or the reason dispatch failed.
   */
  async send(input: ChatSendInput): Promise<ChatSendResult> {
    const { text, delivery = 'queue', signal } = input
    const fail = (code: Failure['code'], error?: unknown): Failure =>
      error === undefined ? { ok: false, code, sessionId: this.id } : { ok: false, code, sessionId: this.id, error }
    const pending = AbortSignal.any(
      signal === undefined
        ? [this.lifetime.signal, this.runtime.signal]
        : [this.lifetime.signal, this.runtime.signal, signal],
    )
    const cancelled = () => pending.aborted
    if (cancelled()) return fail('cancelled')
    if (text.trim() === '') return fail('invalid-message')

    const ready = await waitForReady(this.connect(), pending)
    if (cancelled() || ready === 'cancelled') return fail('cancelled')
    if (ready === 'timeout') return fail('timeout')
    if (ready.kind !== 'ready') return fail('not-ready', ready.kind === 'error' ? ready.error : undefined)

    const session = ready.binding.session
    const snapshot = session.getSnapshot()
    if (snapshot.openState !== 'open' || snapshot.removed) return fail('not-ready', snapshot.openError)
    let submission: ReturnType<typeof session.beginSubmission>
    try {
      submission = session.beginSubmission({ mode: delivery, text, attachments: [] })
    } catch (error) {
      return fail(cancelled() ? 'cancelled' : 'transport', error)
    }
    if (cancelled()) {
      submission.abandon()
      return fail('cancelled')
    }

    try {
      const result = await session.prompt([{ type: 'text', text }], delivery, undefined, submission.requestId)
      if (result.ok) return { ok: true, status: 'accepted', sessionId: this.id }
      return fail(result.error.code.startsWith('gateway/') ? 'transport' : 'rejected', result.error)
    } catch (error) {
      submission.abandon()
      return fail('transport', error)
    }
  }
}
