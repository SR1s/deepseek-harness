/** The right sidebar owns presentation and selection. Only expansion belongs to this entry. */
import { Activity, useCallback, useLayoutEffect, useState, type PropsWithChildren } from 'react'
import { createPortal } from 'react-dom'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, ReferenceIconMedium, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { agentChatViewFor } from './AgentChatView.tsx'
import css from './panel.module.css'

/** The installation's bound view and the Session visible in the fullscreen sidebar. */
export interface FullscreenChatInjected {
  AgentChatView: ReturnType<typeof agentChatViewFor>
  setOpen: (open: boolean) => void
  hooks: { fullscreenSession: HostObservable<SessionId | undefined>; expanded: HostObservable<boolean> }
}

type Props = InjectFace<FullscreenChatInjected> & PropsLocale<'embeddedAgentChat'>

/**
 * Give the shared Session editor one mounted Composer at a time. React Activity
 * restores the main Composer's binding when the floating panel goes away.
 * @param props - The conversation scroll body and the floating panel’s visibility.
 * @returns The original content, paused only behind the open fullscreen chat.
 */
export function ConversationFrame({ children, useExpanded }: PropsWithChildren<Pick<Props, 'useExpanded'>>) {
  // The frame slot also wraps embedded conversations. Only the main occurrence
  // yields its editor, leaving right-sidebar tabs and business panels alone.
  const [main, setMain] = useState(false)
  const identifyFrame = useCallback((node: HTMLSpanElement | null) => {
    if (node) setMain(node.closest('[data-conversation-variant]')?.getAttribute('data-conversation-variant') === 'main')
  }, [])
  const paused = useExpanded(open => main && open)
  return (
    <>
      <span hidden ref={identifyFrame} />
      <Activity mode={paused ? 'hidden' : 'visible'}>{children}</Activity>
    </>
  )
}

/**
 * Render above the fullscreen dock, which covers the shell overlay's stacking context.
 * @param props - Bound view, sidebar and visibility hooks, controls and localized labels.
 * @returns The floating control while a Session is presented fullscreen.
 */
export function FullscreenChat({ useFullscreenSession, useExpanded, setOpen, AgentChatView, t }: Props) {
  const sessionId = useFullscreenSession(id => id)
  const open = useExpanded(value => value)
  const expand = useCallback(() => { setOpen(true) }, [setOpen])
  useLayoutEffect(() => {
    if (!sessionId) setOpen(false)
  }, [sessionId, setOpen])
  if (!sessionId) return null

  const title = t('chat')
  return createPortal(
    <div className={css.fullscreen}>
      {!open && (
        <Tooltip label={title} portal>
          <Button variant="primary" className={css.launcher} aria-label={title} onClick={expand}>
            <ReferenceIconMedium kind="session" size={22} />
          </Button>
        </Tooltip>
      )}
      <AgentChatView fullscreen open={open} onOpenChange={setOpen} sessionId={sessionId} title={title} />
    </div>,
    document.body,
  )
}
