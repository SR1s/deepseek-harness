/** Client reference ownership and one-shot prompt submission. */
import type { SessionBinding, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Generation } from '../runtime/install.ts'
import type { ChatSendInput, ChatSendResult } from './types.ts'

type Failure = Extract<ChatSendResult, { ok: false }>['code']
type Readiness = { readonly binding: SessionBinding } | { readonly error: unknown }
const waitLimit = 15_000

/**
 * Create a structured failure for the originally selected Session.
 * @param code - Submission failure.
 * @param sessionId - Captured Session ID.
 * @param error - Underlying error when one is available.
 * @returns Failed submission result.
 */
export function failure(code: Failure, sessionId: string | null, error?: unknown): ChatSendResult {
  return error === undefined ? { ok: false, code, sessionId } : { ok: false, code, sessionId, error }
}

function wait(ready: Promise<Readiness>, signal: AbortSignal): Promise<Readiness> {
  const cancellation = () => new Error('Session readiness wait cancelled', { cause: signal.reason })
  if (signal.aborted) return Promise.reject(cancellation())
  return new Promise((resolve, reject) => {
    const abort = () => {
      reject(cancellation())
    }
    signal.addEventListener('abort', abort, { once: true })
    void ready.then(resolve).finally(() => {
      signal.removeEventListener('abort', abort)
    })
  })
}

/** A single component's exact Session reference and pending dispatches. */
export class Connection {
  private readonly lifetime = new AbortController()
  private readonly ended = () => {
    this.dispose()
  }
  /** The reference this component owns once retain succeeds. */
  readonly reference: SessionReference | undefined
  /** Outcome of the reference’s initial opening attempt. */
  readonly ready: Promise<Readiness>

  constructor(
    readonly generation: Generation,
    readonly id: SessionId,
  ) {
    try {
      const options = {
        source: 'embeddedAgentChat',
        signal: this.lifetime.signal,
        facets: { conversation: true },
      } as const
      this.reference = generation.sessions.retain(id, options)
      this.ready = this.reference.ready.then(
        binding => ({ binding }),
        (error: unknown) => ({ error }),
      )
    } catch (error) {
      this.ready = Promise.resolve({ error })
    }
    generation.signal.addEventListener('abort', this.ended, { once: true })
  }

  /** Cancel waits and release this occurrence's Session reference once. */
  dispose(): void {
    if (this.lifetime.signal.aborted) return
    this.lifetime.abort()
    this.generation.signal.removeEventListener('abort', this.ended)
    this.reference?.release()
  }

  /**
   * Wait for the captured reference, then invoke the official Session submission exactly once.
   * @param input - Validated, nonblank text and optional delivery and cancellation.
   * @returns Acceptance or a failure for the captured Session.
   */
  async send(input: ChatSendInput): Promise<ChatSendResult> {
    const deadline = AbortSignal.timeout(waitLimit)
    const owners = [this.lifetime.signal, deadline]
    if (input.signal !== undefined) owners.push(input.signal)
    const waiting = AbortSignal.any(owners)
    const isAborted = () => waiting.aborted
    const cancelled = () =>
      failure(waiting.reason === deadline.reason && deadline.aborted ? 'timeout' : 'cancelled', this.id)
    let ready: Readiness
    try {
      ready = await wait(this.ready, waiting)
    } catch {
      return cancelled()
    }
    if (isAborted()) return cancelled()
    if ('error' in ready) return failure('not-ready', this.id, ready.error)
    const { binding } = ready
    const { session } = binding
    const snapshot = session.getSnapshot()
    if (snapshot.openState !== 'open' || snapshot.removed || this.generation.sessions.binding(this.id) !== binding) {
      return failure('not-ready', this.id, snapshot.openError ?? undefined)
    }

    const accepted: ChatSendResult = { ok: true, status: 'accepted', sessionId: this.id }
    const observed = Promise.withResolvers<ChatSendResult>()
    const mode = input.delivery ?? 'queue'
    let abandon: (() => void) | undefined
    try {
      const submission = session.beginSubmission({
        mode,
        text: input.text,
        attachments: [],
        onAccept: () => {
          observed.resolve(accepted)
        },
      })
      abandon = () => {
        submission.abandon()
      }
      // Reserving the submission can notify subscribers before the prompt is dispatched.
      if (isAborted()) {
        abandon()
        return cancelled()
      }
      const receipt = session.prompt([{ type: 'text', text: input.text }], mode, undefined, submission.requestId).then(
        result =>
          result.ok
            ? accepted
            : failure(
              result.error.code === 'gateway/internal' || result.error.code === 'gateway/cancelled'
                ? 'transport'
                : 'rejected',
              this.id,
              result.error,
            ),
        (error: unknown) => {
          abandon?.()
          return failure('transport', this.id, error)
        },
      )
      return await Promise.race([observed.promise, receipt])
    } catch (error) {
      abandon?.()
      return failure('transport', this.id, error)
    }
  }
}
