/** Panel feedback and inline Conversation for the selected Session. */
import { useCallback } from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatText } from '../locales.ts'
import type { AgentChatDependencies } from '../runtime.ts'
import type { ConversationFeedback, ConversationRenderer } from './Conversation.tsx'
import type { useChatSession } from './session.ts'
import css from './conversation.module.css'

type InlineProps = ConversationFeedback & { renderer: ConversationRenderer; reference: SessionReference }
type SessionContentProps = AgentChatDependencies &
  Pick<ReturnType<typeof useChatSession>, 'result' | 'retry'> & { sessionId: SessionId | undefined }

/**
 * Present the current selection without mounting an editor for a pending reference.
 * @param props - Installed capabilities, selection and acquisition result.
 * @returns The current status or the official Conversation bound to the ready reference.
 */
export function SessionContent({ runtime, t, sessionId, result, retry }: SessionContentProps) {
  if (!runtime)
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
  return (
    <div className={css.content}>
      <ErrorBoundary fallback={<Failure t={t} retry={retry} />} resetKeys={[result]}>
        <InlineConversation renderer={runtime.renderer} reference={result} t={t} retry={retry} />
      </ErrorBoundary>
    </div>
  )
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
export function Failure({ t, retry }: ConversationFeedback) {
  return (
    <div className={css.status} role="alert">
      {t('failed')}
      <Button variant="outline" size="sm" onClick={retry}>
        {t('retry')}
      </Button>
    </div>
  )
}

function InlineConversation({ renderer: { SessionProvider, renderSlot }, reference, t, retry }: InlineProps) {
  const empty = useCallback(() => <Failure t={t} retry={retry} />, [t, retry])
  return (
    <SessionProvider session={reference} empty={empty}>
      {renderSlot('embeddedAgentChat.conversation', { t, retry }, { fallback: empty() })}
    </SessionProvider>
  )
}
