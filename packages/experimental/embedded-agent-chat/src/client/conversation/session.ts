/** Retention follows the view's selection. Editor mounting follows visibility. */
import { useEffect, useReducer, useState } from 'react'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatRuntime } from '../runtime.ts'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    embeddedAgentChat: unknown
  }
}

type SessionResult = SessionReference | 'failed'

interface Attempt {
  runtime: ChatRuntime
  id: SessionId
  revision: number
  result: SessionResult
}

/**
 * Keep an opened Session across collapses. A close during initial loading
 * cancels the unfinished acquisition, including its independent ready waiter.
 * @param runtime - Runtime for the current service generation, if available.
 * @param id - Selected Session.
 * @param open - Controlled visibility.
 * @returns Only the result owned by this selection and retry.
 */
export function useChatSession(
  runtime: ChatRuntime | undefined,
  id: SessionId | undefined,
  open: boolean,
): {
  result: SessionResult | undefined
  retry: () => void
} {
  const [revision, retry] = useReducer((n: number) => n + 1, 0)
  const [attempt, setAttempt] = useState<Attempt>()

  // Hide the previous Session on the first render after a switch, before effects run.
  const isCurrentAttempt =
    attempt !== undefined && attempt.runtime === runtime && attempt.id === id && attempt.revision === revision
  const result = isCurrentAttempt ? attempt.result : undefined

  const hasLoadedSession = result !== undefined && result !== 'failed'
  const shouldRetain = open || hasLoadedSession

  useEffect(() => {
    setAttempt(undefined)
    if (!runtime || !id || !shouldRetain || runtime.signal.aborted) return

    // Wait for the first catalog. React unsubscribes before retain() updates the list.
    const { list } = runtime.sessions
    if (list.getSnapshot().phase === 'pending') {
      return list.subscribe(function resumeWhenCatalogReady() {
        if (list.getSnapshot().phase === 'ready') retry()
      })
    }

    // Bind the acquired Session to this selection and retry.
    return acquireSession(runtime, id, function recordResult(result) {
      setAttempt({ runtime, id, revision, result })
    })
  }, [runtime, id, shouldRetain, revision])

  return { result, retry }
}

/** Retain one Session until release, runtime disposal or failure. Ignore late readiness after release. */
function acquireSession(
  { sessions, signal }: ChatRuntime,
  id: SessionId,
  onResult: (result: SessionResult) => void,
): (() => void) | undefined {
  let reference: SessionReference
  try {
    reference = sessions.retain(id, { source: 'embeddedAgentChat', facets: { conversation: true } })
  } catch {
    onResult('failed')
    return
  }

  let live = true
  function release(): void {
    if (!live) return
    live = false
    signal.removeEventListener('abort', release)
    reference.release()
  }

  function settle(binding?: SessionReference['binding']): void {
    if (!live) return
    // A remote open failure can settle ready with an error snapshot.
    const failed = !binding || binding.session.getSnapshot().openState === 'error'
    if (failed) release()
    onResult(failed ? 'failed' : reference)
  }

  signal.addEventListener('abort', release)
  void reference.ready.then(settle, () => {
    settle()
  })
  return release
}
