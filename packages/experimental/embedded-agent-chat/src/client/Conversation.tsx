/** Only renderer-registered components dispatch Session and Conversation slots. */
import { useId, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ErrorBoundary } from 'react-error-boundary'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type {
  InjectFace, PropsLocale, PropsRenderFactories, PropsRenderSlots, PropsRuntime,
} from '@deepseek-ai/dsh-client-ui-slots'
import type { ChatGeneration, Destination } from './runtime.tsx'
import type { ChatText } from './locales.ts'
import css from './panel.module.css'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /**
     * Private to the optional embedded Chat plugin. The sole occupant receives
     * the panel's retry action and Session scope. Without it the panel shows
     * a retryable error. Business plugins should render AgentChatView.
     */
    'embeddedAgentChat.conversation': { kind: 'single'; scope: 'session'; owner: { retry: () => void } }
  }
}

type TextProps = PropsLocale<'embeddedAgentChat'>
type OutletProps = PropsRenderSlots<'embeddedAgentChat.conversation'> & TextProps
  & InjectFace<{ hooks: { outlets: ObservableSnapshot<readonly Destination[]> } }>
type ConversationProps = PropsRuntime<'embeddedAgentChat.conversation'> & PropsRenderFactories & TextProps

/**
 * A failed connection or render can be retried without closing the panel.
 * @param props - Panel copy and the retry action for this selection.
 * @returns An accessible error with a retry button.
 */
export function Failure({ t, retry }: { t: ChatText; retry: () => void }) {
  return (
    <div className={css.status} role="alert">
      {t('failed')}
      <Button variant="outline" size="sm" onClick={retry}>{t('retry')}</Button>
    </div>
  )
}

/**
 * A destination exists only for the currently open, ready panel.
 * @param props - Current generation, retained reference and retry action.
 * @returns The in-panel DOM destination for the official Conversation.
 */
export function ConversationTarget({ chat, reference, retry }: {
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

/**
 * Project the authorized subtree into each panel's own DOM destination.
 * @param props - Renderer-provided Session scope, child slot and live destinations.
 * @returns Portals for this generation’s open panels.
 */
export function ConversationOutlets({ SessionProvider, renderSlot, useOutlets, t }: OutletProps) {
  const destinations = useOutlets(value => value)
  return destinations.map(({ id, target, reference, retry }) => {
    const failure = <Failure t={t} retry={retry} />
    return createPortal(
      <ErrorBoundary fallback={failure} resetKeys={[reference]}>
        <SessionProvider session={reference} empty={() => failure}>
          {renderSlot('embeddedAgentChat.conversation', { retry }, { fallback: failure })}
        </SessionProvider>
      </ErrorBoundary>,
      target, id,
    )
  })
}

function ChatOnly({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

/**
 * Keep the embedded Composer docked even for an existing blank Session.
 * @param props - Session-scoped renderer capabilities and the owning panel’s retry action.
 * @returns The Chat view and Composer or the current Session status.
 */
export function Conversation({ useSession, renderFactorySlot, retry, t }: ConversationProps) {
  const state = useSession(session => session.openState)
  const failure = <Failure t={t} retry={retry} />
  if (state === 'error') return failure
  if (state !== 'open') return <div className={css.status} role="status">{t('loading')}</div>
  return renderFactorySlot('conversation.content', { variant: 'embedded', phase: 'active', hero: false }, {
    slots: { views: ChatOnly }, fallback: failure,
  })
}
