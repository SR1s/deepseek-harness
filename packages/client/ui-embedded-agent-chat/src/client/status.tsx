/** Session readiness and the panel's localized empty, loading, and error views. */
import type { SessionFace } from '@deepseek-ai/dsh-api-session-controller/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ChatTranslate } from './locales.ts'
import css from './panel.module.css'

type Failure = 'missingSession' | 'failed'
type Status = Failure | 'unavailable' | 'noSession' | 'loading'

/**
 * Classify the Controller's resolved open attempt or later history failure.
 * @param snapshot - Current Session snapshot.
 * @returns A panel failure label, or undefined when the Session has no open error.
 */
export function sessionFailure(snapshot: ReturnType<SessionFace['getSnapshot']>): Failure | undefined {
  if (snapshot.openState !== 'error') return undefined
  const code = snapshot.openError?.code
  return code === 'session/not-found' || code === 'subagent/not-found' ? 'missingSession' : 'failed'
}

/**
 * Present one status within the visible panel.
 * @param props - Localized status and optional retry action.
 * @returns Announced status and recovery button when supplied.
 */
export function ChatStatus(props: { state: Status; t: ChatTranslate; retry?: () => void }) {
  const { state, t, retry } = props
  const isError = state !== 'loading' && state !== 'noSession'
  return (
    <div className={css.status}>
      <div role={isError ? 'alert' : 'status'}>{t(state)}</div>
      {retry === undefined ? null : <Button onClick={retry}>{t('retry')}</Button>}
    </div>
  )
}
