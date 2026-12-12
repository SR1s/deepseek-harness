/** Retention follows the view's selection. Editor mounting follows visibility. */
import { useEffect, useReducer, useState } from 'react'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatGeneration } from '../runtime.tsx'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    embeddedAgentChat: unknown
  }
}

interface Attempt {
  chat: ChatGeneration
  id: SessionId
  revision: number
  result: SessionReference | 'failed'
}

/**
 * Keep an opened Session across collapses. A close during initial loading
 * cancels the unfinished acquisition, including its independent ready waiter.
 * @param chat - Current Cordis generation.
 * @param id - Selected Session.
 * @param open - Controlled visibility.
 * @returns Only the result owned by this selection and retry.
 */
export function useChatSession(
  chat: ChatGeneration | undefined,
  id: SessionId | undefined,
  open: boolean,
): {
  result: Attempt['result'] | undefined
  retry: () => void
} {
  const [revision, retry] = useReducer((n: number) => n + 1, 0)
  const [attempt, setAttempt] = useState<Attempt>()
  const result =
    attempt && attempt.chat === chat && attempt.id === id && attempt.revision === revision ? attempt.result : undefined
  const retain = open || (result !== undefined && result !== 'failed')

  useEffect(() => {
    setAttempt(undefined)
    if (!chat || !id || !retain || chat.signal.aborted) return
    let reference: SessionReference
    try {
      reference = chat.sessions.retain(id, { source: 'embeddedAgentChat' })
    } catch {
      setAttempt({ chat, id, revision, result: 'failed' })
      return
    }
    let live = true
    const release = (): void => {
      if (!live) return
      live = false
      chat.signal.removeEventListener('abort', release)
      reference.release()
    }
    chat.signal.addEventListener('abort', release)
    const settle = (binding?: SessionReference['binding']): void => {
      if (!live) return
      // A remote open failure can settle ready with an error snapshot.
      const failed = !binding || binding.session.getSnapshot().openState === 'error'
      if (failed) release()
      setAttempt({ chat, id, revision, result: failed ? 'failed' : reference })
    }
    void reference.ready.then(settle, () => {
      settle()
    })
    return release
  }, [chat, id, retain, revision])

  return { result, retry }
}
