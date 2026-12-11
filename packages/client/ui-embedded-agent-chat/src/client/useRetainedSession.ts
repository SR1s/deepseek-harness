/** React ownership of a selected Session reference across panel visibility changes. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatGeneration, RetainedSession } from './runtime.ts'
import { sessionFailure } from './status.tsx'

type SessionState =
  | { state: 'loading' | 'missingSession' | 'failed' }
  | { state: 'ready'; session: RetainedSession }

interface Selection {
  readonly generation: ChatGeneration | undefined
  readonly sessionId: SessionId | undefined
  readonly attempt: number
  readonly result: SessionState
}

const LOADING: SessionState = { state: 'loading' }

interface Request {
  readonly cancellation: AbortController
  session?: RetainedSession
  ready: boolean
}

/**
 * Retain a Session on demand and keep settled references while the panel is closed.
 * @param generation - Exact Runtime generation, when available.
 * @param sessionId - Selected Session identity, when present.
 * @param open - Whether to start or continue a pending acquisition.
 * @returns Current readiness and a fresh acquisition action.
 */
export function useRetainedSession(
  generation: ChatGeneration | undefined,
  sessionId: SessionId | undefined,
  open: boolean,
): { result: SessionState; retry: () => void } {
  const active = useRef<Request>()
  const [attempt, setAttempt] = useState(0)
  const [selection, setSelection] = useState<Selection>({ generation, sessionId, attempt, result: LOADING })
  const sameSelection = selection.generation === generation && selection.sessionId === sessionId && selection.attempt === attempt
  if (!sameSelection) setSelection({ generation, sessionId, attempt, result: LOADING })

  useEffect(() => () => {
    const request = active.current
    active.current = undefined
    request?.cancellation.abort()
    request?.session?.release()
  }, [generation, sessionId, attempt])

  useEffect(() => {
    if (!open || generation === undefined || sessionId === undefined || generation.signal.aborted) return
    if (active.current !== undefined) return

    const publish = (result: SessionState) => { setSelection({ generation, sessionId, attempt, result }) }
    publish(LOADING)
    const request: Request = { ready: false, cancellation: new AbortController() }
    const signal = AbortSignal.any([generation.signal, request.cancellation.signal])
    active.current = request
    const isCurrent = () => active.current === request && !signal.aborted

    function release() {
      if (active.current !== request) return
      active.current = undefined
      request.cancellation.abort()
      request.session?.release()
    }

    async function waitUntilReady(capabilities: ChatGeneration, id: SessionId) {
      try {
        const catalog = capabilities.prepareSession(id, signal)
        if (catalog !== undefined) await catalog
        if (!isCurrent()) return
        const session = capabilities.retain(id)
        if (session === undefined) {
          release()
          publish({ state: 'missingSession' })
          return
        }
        request.session = session
        const binding = await session.reference.ready
        if (!isCurrent()) return
        const failure = sessionFailure(binding.session.getSnapshot())
        if (failure === undefined) {
          request.ready = true
          publish({ state: 'ready', session })
        } else {
          release()
          publish({ state: failure })
        }
      } catch (_readyFailed) {
        if (!isCurrent()) return
        release()
        publish({ state: 'failed' })
      }
    }

    void waitUntilReady(generation, sessionId)
    return () => {
      if (!request.ready) release()
    }
  }, [open, generation, sessionId, attempt])

  const retry = useCallback(() => { setAttempt(value => value + 1) }, [])
  return { result: sameSelection ? selection.result : LOADING, retry }
}
