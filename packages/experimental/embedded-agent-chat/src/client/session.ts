import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { useGeneration, type Generation } from './runtime.tsx'

/** A literal text prompt with optional pre-dispatch cancellation. */
export interface ChatSendInput {
  text: string
  delivery?: 'queue' | 'steer'
  signal?: AbortSignal
}

/** Host acceptance or the reason this invocation could not establish acceptance. */
export type ChatSendResult =
  | { ok: true; status: 'accepted'; sessionId: SessionId }
  | {
    ok: false
    code: 'no-session' | 'invalid-message' | 'unavailable' | 'not-ready' | 'timeout' | 'cancelled' | 'rejected' | 'transport'
    sessionId: SessionId | null
    error?: unknown
  }

/** Operations on one mounted surface. */
export interface AgentChatController {
  open(): void
  hide(): void
  send(input: ChatSendInput): Promise<ChatSendResult>
}

type SendFailure = Extract<ChatSendResult, { ok: false }>['code']
type Connection = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; reference: SessionReference }

function failure(sessionId: SessionId | null, code: SendFailure, error?: unknown): ChatSendResult {
  return { ok: false, code, sessionId, error }
}

const READY_TIMEOUT_MS = 15_000

class SessionOwner {
  private readonly lifetime = new AbortController()
  private reference: SessionReference | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private timeout = new AbortController()

  constructor(
    readonly sessionId: SessionId | null,
    readonly generation: Generation | undefined,
    private readonly publish: (connection: Connection) => void,
  ) {
    generation?.signal.addEventListener('abort', this.dispose, { once: true })
  }

  readonly dispose = () => {
    this.lifetime.abort()
    this.generation?.signal.removeEventListener('abort', this.dispose)
    this.release()
  }

  release(): void {
    clearTimeout(this.timer)
    this.reference?.release()
    this.reference = undefined
  }

  ensure(): SessionReference | undefined {
    if (this.lifetime.signal.aborted || this.generation?.signal.aborted !== false || this.sessionId === null) return
    if (this.reference !== undefined) return this.reference
    this.timeout = new AbortController()
    try {
      const reference = this.generation.sessions.retain(this.sessionId, {
        source: 'embeddedAgentChat', facets: { conversation: true },
      })
      this.reference = reference
      this.publish({ kind: 'loading' })
      this.timer = setTimeout(() => {
        this.timeout.abort()
        this.release()
        this.publish({ kind: 'failed' })
      }, READY_TIMEOUT_MS)
      void reference.ready.then((binding) => {
        if (this.reference !== reference) return
        clearTimeout(this.timer)
        const state = binding.session.getSnapshot()
        this.publish(state.openState === 'open' && !state.removed
          ? { kind: 'ready', reference }
          : { kind: 'failed' })
      }, () => {
        if (this.reference !== reference) return
        this.release()
        this.publish({ kind: 'failed' })
      })
      return reference
    } catch (_retainFailed) {
      this.publish({ kind: 'failed' })
      return undefined
    }
  }

  async send({ text, delivery = 'queue', signal }: ChatSendInput): Promise<ChatSendResult> {
    const id = this.sessionId
    if (this.lifetime.signal.aborted || signal?.aborted) return failure(id, 'cancelled')
    if (text.trim() === '') return failure(id, 'invalid-message')
    if (this.generation?.signal.aborted !== false) return failure(id, 'unavailable')
    if (id === null) return failure(id, 'no-session')
    const reference = this.ensure()
    if (reference === undefined) return failure(id, 'not-ready')
    const timeout = this.timeout.signal
    const wait = AbortSignal.any(signal === undefined
      ? [this.lifetime.signal, timeout] : [this.lifetime.signal, timeout, signal])
    try {
      await awaitReady(reference, wait)
    } catch (error) {
      if (!wait.aborted) return failure(id, 'not-ready', error)
    }
    if (wait.aborted) return failure(id, timeout.aborted ? 'timeout' : 'cancelled')
    if (this.reference !== reference) return failure(id, 'not-ready')

    try {
      const { session } = reference.binding
      const state = session.getSnapshot()
      if (state.openState !== 'open' || state.removed) return failure(id, 'not-ready')
      const submission = session.beginSubmission({ mode: delivery, text, attachments: [] })
      try {
        const receipt = await session.prompt([{ type: 'text', text }], delivery, undefined, submission.requestId)
        if (receipt.ok) return { ok: true, status: 'accepted', sessionId: id }
        const { code } = receipt.error
        const transport = code === 'gateway/internal' || code === 'gateway/cancelled' || code === 'gateway/peer-disposed'
        return failure(id, transport ? 'transport' : 'rejected', receipt.error)
      } catch (error) {
        submission.abandon()
        return failure(id, 'transport', error)
      }
    } catch (error) {
      return failure(id, 'not-ready', error)
    }
  }
}

async function awaitReady(reference: SessionReference, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  const aborted = Promise.withResolvers<never>()
  const cancel = () => { aborted.reject(signal.reason) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    await Promise.race([reference.ready, aborted.promise])
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

interface ChatSessionView {
  open: boolean
  hide: () => void
  toggle: () => void
  generation: Generation | undefined
  connection: Connection | undefined
  navigate: () => void
  navigationFailed: boolean
}

/** Own the target and controller for one mounted Window or Dock.
 * @param sessionId - target selected by the business panel.
 * @param ref - receiver of the mounted controller.
 * @returns Internal display, connection and navigation bindings.
 */
export function useChatSession(sessionId: SessionId | null, ref: Ref<AgentChatController> | undefined): ChatSessionView {
  const generation = useGeneration()
  const ownerRef = useRef<SessionOwner | null>(null)
  const mounted = useRef<AgentChatController | null>(null)
  const [open, setOpen] = useState(false)
  const [feedback, setFeedback] = useState<{ owner: SessionOwner; connection: Connection }>()
  const [navigationFailed, setNavigationFailed] = useState(false)

  useLayoutEffect(() => {
    const owner = new SessionOwner(sessionId, generation, (connection) => { setFeedback({ owner, connection }) })
    ownerRef.current = owner
    setNavigationFailed(false)
    return () => {
      ownerRef.current = null
      owner.dispose()
    }
  }, [sessionId, generation])

  useLayoutEffect(() => {
    if (open) ownerRef.current?.ensure()
  }, [open, sessionId, generation])

  useImperativeHandle(ref, () => {
    const controller: AgentChatController = {
      open() { if (mounted.current === controller) setOpen(true) },
      hide() { if (mounted.current === controller) setOpen(false) },
      send(input) {
        if (mounted.current !== controller) return Promise.resolve(failure(null, 'cancelled'))
        const owner = ownerRef.current
        setOpen(true)
        return owner?.send(input) ?? Promise.resolve(failure(null, 'cancelled'))
      },
    }
    mounted.current = controller
    return controller
  }, [])
  useLayoutEffect(() => () => { mounted.current = null }, [])

  function navigate() {
    if (generation === undefined || sessionId === null) return
    const owner = ownerRef.current
    flushSync(() => { setOpen(false) })
    try {
      generation.openSession(sessionId)
      owner?.release()
      setFeedback(undefined)
    } catch (_navigationFailed) {
      setNavigationFailed(true)
      setOpen(true)
    }
  }

  const connection = feedback?.owner.sessionId === sessionId && feedback.owner.generation === generation
    ? feedback.connection : undefined
  return {
    open, hide: () => { setOpen(false) }, toggle: () => { setOpen(value => !value) },
    generation, connection, navigate, navigationFailed,
  }
}
