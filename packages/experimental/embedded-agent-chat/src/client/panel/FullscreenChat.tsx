/** The frame owns fullscreen and the main view owns Session selection. */
import { useCallback, useState, type ComponentType } from 'react'
import { createPortal } from 'react-dom'
import { Button, ReferenceIconMedium } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AgentChatDependencies } from '../runtime.ts'
import type { AgentChatViewProps } from './props.ts'
import css from './panel.module.css'

/** Shell state and the view bound to this installation. */
export type FullscreenChatProps = Pick<PropsRuntime<'shell.overlay'>, 'useSessions'> & {
  AgentChatView: ComponentType<AgentChatViewProps>
  useChat: SnapshotSelectorHook<AgentChatDependencies>
}

/**
 * Keep the panel mounted across collapses so its existing Session lease survives.
 * @param props - Shell selectors and the installed view.
 * @returns The launcher or the panel for the main Session.
 */
export function FullscreenChat({ useSessions, useChat, AgentChatView }: FullscreenChatProps) {
  const [open, setOpen] = useState(false)
  const expand = useCallback(() => setOpen(true), [])
  const sessionId = useSessions(({ byId }) =>
    Object.values(byId).find(session => (session.retainedBy.mainView ?? 0) > 0)?.id,
  )
  const title = useChat(({ t }) => t('chat'))
  if (!sessionId) return null

  // The shell overlay sits below the fullscreen sidebar. Keep the same React tree above it.
  return createPortal(
    <div className={css.fullscreen}>
      {!open && (
        <Button className={css.launcher} variant="primary" aria-label={title} onClick={expand}>
          <ReferenceIconMedium kind="session" size={22} />
        </Button>
      )}
      <AgentChatView open={open} onOpenChange={setOpen} title={title} sessionId={sessionId} />
    </div>,
    document.body,
  )
}
