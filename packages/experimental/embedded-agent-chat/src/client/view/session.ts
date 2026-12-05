/** Ownership and submission for one committed Runtime/Session target. */
import type { SessionBinding, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatSendInput, ChatSendResult } from '../types.ts'
import type { RuntimeGeneration } from '../runtime/install.ts'

type Failure = Extract<ChatSendResult, { ok: false }>
type Connection = 'loading' | 'ready' | 'failed'
const readyTimeoutMs = 15_000

/**
 * Build a scoped send failure.
 * @param code - outcome of this operation.
 * @param sessionId - the target captured for this call.
 * @param error - optional underlying failure.
 * @returns the failed result.
 */
export function sendFailure(code: Failure['code'], sessionId: SessionId | null, error?: unknown): Failure {
  return error === undefined ? { ok: false, code, sessionId } : { ok: false, code, sessionId, error }
}

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted
}

async function waitForBinding(ready: Promise<SessionBinding>, signal: AbortSignal): Promise<SessionBinding | undefined> {
  if (signal.aborted) return
  let abort = (): void => {}
  const cancelled = new Promise<undefined>((resolve) => {
    abort = () => { resolve(undefined) }
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    return await Promise.race([ready, cancelled])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

/** Holds the reference and readiness for a single committed target. */
export class ChatSession {
  private readonly life = new AbortController()
  private retained: { readonly reference: SessionReference; readonly wait: AbortController } | undefined
  private stopWatching: (() => void) | undefined
  private connection: Connection | undefined

  /**
   * @param generation - current Cordis capability generation.
   * @param id - committed Session prop.
   * @param onChange - publish a change to this target's connection.
   */
  constructor(
    readonly generation: RuntimeGeneration,
    readonly id: SessionId,
    private readonly onChange: () => void,
  ) {
    generation.signal.addEventListener('abort', this.dispose, { once: true })
  }

  /** Current connection, absent before first acquisition. */
  get status() { return this.connection }

  /** A ready reference suitable for the renderer. */
  get reference() { return this.connection === 'ready' ? this.retained?.reference : undefined }

  /**
   * Start a lazy acquisition shared by all calls for this target.
   * @returns the retained reference, if acquired.
   */
  acquire(): SessionReference | undefined {
    if (isAborted(this.life.signal) || isAborted(this.generation.signal)) return
    if (this.retained !== undefined) return this.retained.reference
    if (this.connection === 'failed') return

    const wait = new AbortController()
    let reference: SessionReference
    try {
      reference = this.generation.sessions.retain(this.id, {
        source: 'embeddedAgentChat',
        facets: { conversation: true },
        signal: wait.signal,
      })
    } catch (_acquireError) {
      this.update('failed')
      return
    }
    if (isAborted(this.life.signal) || isAborted(this.generation.signal)) {
      reference.release()
      return
    }

    this.retained = { reference, wait }
    this.update('loading')
    void reference.ready.then((binding) => {
      if (this.retained?.reference !== reference) return
      const read = () => {
        const snapshot = binding.session.getSnapshot()
        this.update(snapshot.removed || snapshot.openState === 'error' ? 'failed'
          : snapshot.openState === 'open' ? 'ready' : 'loading')
      }
      this.stopWatching = binding.session.subscribe(read)
      read()
    }, () => {
      if (this.retained?.reference === reference) this.update('failed')
    })
    return reference
  }

  /** Cancel unsubmitted waits and release the reference before retry or navigation. */
  reset(): void {
    const retained = this.retained
    this.retained = undefined
    this.stopWatching?.()
    this.stopWatching = undefined
    retained?.wait.abort()
    retained?.reference.release()
    this.update(undefined)
  }

  /** Invalidate the target before releasing its resources. */
  dispose = (): void => {
    this.generation.signal.removeEventListener('abort', this.dispose)
    this.life.abort()
    this.reset()
  }

  private owns(reference: SessionReference): boolean {
    return this.retained?.reference === reference
  }

  private update(status: Connection | undefined): void {
    if (status === this.connection) return
    this.connection = status
    this.onChange()
  }

  /**
   * Wait for this target and dispatch its prompt once.
   * @param input - validated text and optional delivery/cancellation.
   * @returns the target's actual admission outcome.
   */
  async send(input: ChatSendInput): Promise<ChatSendResult> {
    const { id, generation } = this
    const { text, delivery = 'queue' } = input
    const timeout = AbortSignal.timeout(readyTimeoutMs)
    const signals = [this.life.signal, generation.signal, timeout]
    if (input.signal !== undefined) signals.push(input.signal)
    const signal = AbortSignal.any(signals)
    const cancellation = () => sendFailure(timeout.aborted && signal.reason === timeout.reason ? 'timeout' : 'cancelled', id)
    if (isAborted(signal)) return cancellation()

    const reference = this.acquire()
    if (isAborted(signal)) return cancellation()
    if (reference === undefined) return sendFailure('not-ready', id)
    let binding: SessionBinding | undefined
    try {
      binding = await waitForBinding(reference.ready, signal)
    } catch (error) {
      if (isAborted(signal)) return cancellation()
      if (this.retained?.reference !== reference) return sendFailure('cancelled', id)
      return sendFailure('not-ready', id, error)
    }
    if (isAborted(signal)) return cancellation()
    if (binding === undefined || !this.owns(reference)) return sendFailure('cancelled', id)

    const session = binding.session
    const snapshot = session.getSnapshot()
    if (snapshot.removed || snapshot.openState !== 'open') return sendFailure('not-ready', id, snapshot.openError)
    try {
      const submission = session.beginSubmission({ mode: delivery, text, attachments: [] })
      try {
        if (isAborted(signal) || !this.owns(reference)) {
          submission.abandon()
          return isAborted(signal) ? cancellation() : sendFailure('cancelled', id)
        }
        const result = await session.prompt([{ type: 'text', text }], delivery, undefined, submission.requestId)
        if (result.ok) return { ok: true, status: 'accepted', sessionId: id }
        const { error } = result
        return sendFailure(error.code === 'gateway/internal' || error.code === 'gateway/cancelled' ? 'transport' : 'rejected', id, error)
      } catch (error) {
        submission.abandon()
        return sendFailure('transport', id, error)
      }
    } catch (error) {
      return sendFailure('transport', id, error)
    }
  }
}
