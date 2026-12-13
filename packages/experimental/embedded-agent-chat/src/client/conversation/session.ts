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

interface Attempt {
  runtime: ChatRuntime
  id: SessionId
  revision: number
  result: SessionReference | 'failed'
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
  result: Attempt['result'] | undefined
  retry: () => void
} {
  const [revision, requestSession] = useReducer((n: number) => n + 1, 0)
  const [attempt, setAttempt] = useState<Attempt>()
  const result =
    attempt && attempt.runtime === runtime && attempt.id === id && attempt.revision === revision
      ? attempt.result
      : undefined
  const retain = open || (result !== undefined && result !== 'failed')

  useEffect(() => {
    setAttempt(undefined)
    if (!runtime || !id || !retain || runtime.signal.aborted) return

    // React removes this subscription before the next effect retains the session and updates the list.
    const { list } = runtime.sessions
    if (list.getSnapshot().phase === 'pending') {
      return list.subscribe(function resumeWhenCatalogReady() {
        if (list.getSnapshot().phase === 'ready') requestSession()
      })
    }

    let reference: SessionReference
    try {
      reference = runtime.sessions.retain(id, { source: 'embeddedAgentChat' })
    } catch {
      setAttempt({ runtime, id, revision, result: 'failed' })
      return
    }
    let live = true
    const release = (): void => {
      if (!live) return
      live = false
      runtime.signal.removeEventListener('abort', release)
      reference.release()
    }
    runtime.signal.addEventListener('abort', release)
    const settle = (binding?: SessionReference['binding']): void => {
      if (!live) return
      // A remote open failure can settle ready with an error snapshot.
      const failed = !binding || binding.session.getSnapshot().openState === 'error'
      if (failed) release()
      setAttempt({ runtime, id, revision, result: failed ? 'failed' : reference })
    }
    void reference.ready.then(settle, () => {
      settle()
    })
    return release
  }, [runtime, id, retain, revision])

  return { result, retry: requestSession }
}
