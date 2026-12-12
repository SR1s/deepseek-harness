/** Panel content for the selected Session, including the destination for the official view. */
import { useId, useLayoutEffect, useRef } from 'react'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatText } from '../locales.ts'
import type { ChatGeneration, Runtime } from '../runtime.tsx'
import type { useChatSession } from './session.ts'
import css from './conversation.module.css'

type SessionContentProps = Runtime & ReturnType<typeof useChatSession> & { sessionId: SessionId | undefined }

/**
 * Present the current selection without mounting an editor for a pending reference.
 * @param props - Installed capabilities, selection and acquisition result.
 * @returns The status for this selection or a destination for its ready reference.
 */
export function SessionContent({ chat, t, sessionId, result, retry }: SessionContentProps) {
  if (!chat)
    return (
      <div className={css.status} role="alert">
        {t('unavailable')}
      </div>
    )
  if (!sessionId)
    return (
      <div className={css.status} role="status">
        {t('empty')}
      </div>
    )
  if (result === 'failed') return <Failure t={t} retry={retry} />
  if (!result) return <Loading t={t} />
  return <ConversationTarget chat={chat} reference={result} retry={retry} />
}

/**
 * Use the same progress message before and after binding to the Session.
 * @param props - Panel copy.
 * @returns The connecting status.
 */
export function Loading({ t }: { t: ChatText }) {
  return (
    <div className={css.status} role="status">
      {t('loading')}
    </div>
  )
}

/**
 * A failed connection or render can be retried without closing the panel.
 * @param props - Panel copy and the retry action for this selection.
 * @returns An accessible error with a retry button.
 */
export function Failure({ t, retry }: { t: ChatText; retry: () => void }) {
  return (
    <div className={css.status} role="alert">
      {t('failed')}
      <Button variant="outline" size="sm" onClick={retry}>
        {t('retry')}
      </Button>
    </div>
  )
}

/**
 * A destination exists only for the currently open, ready panel.
 * @param props - Current generation, retained reference and retry action.
 * @returns The in-panel DOM destination for the official Conversation.
 */
export function ConversationTarget({
  chat,
  reference,
  retry,
}: {
  chat: ChatGeneration
  reference: SessionReference
  retry: () => void
}) {
  const target = useRef<HTMLDivElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    if (!target.current || chat.signal.aborted) return
    return chat.mount({ id, target: target.current, reference, retry })
  }, [chat, id, reference, retry])
  return <div className={css.content} ref={target} />
}
