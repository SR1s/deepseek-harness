/** The built-in panel shares the shell's current Session without navigating the workspace. */
import { useCallback, useState, type ComponentType } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AgentChatDependencies } from '../runtime.ts'
import type { AgentChatViewProps } from './props.ts'
import css from './panel.module.css'

/** Shell selection and the same bound view exposed to business plugins. */
export type PluginsChatProps = Pick<PropsRuntime<'shell.overlay'>, 'useSessions'> & InjectFace<{
  AgentChatView: ComponentType<AgentChatViewProps>
  hooks: { chat: HostObservable<AgentChatDependencies> }
}>

/**
 * Keep the view mounted across collapses so it can reuse a ready reference.
 * @param props - Session selector, localized copy and the installed panel.
 * @returns A launcher or the expanded panel in the bottom right of the shell.
 */
export function PluginsChat({ useSessions, useChat, AgentChatView }: PluginsChatProps) {
  const [open, setOpen] = useState(false)
  const expand = useCallback(() => { setOpen(true) }, [])
  const title = useChat(({ t }) => t('chat'))
  const sessionId = useSessions(({ byId }) =>
    Object.values(byId).find(session => (session.retainedBy.mainView ?? 0) > 0)?.id)

  return (
    <div className={css.pluginsChat} data-open={open || undefined}>
      {!open && <Button variant="primary" onClick={expand}>{title}</Button>}
      <AgentChatView title={title} open={open} onOpenChange={setOpen} sessionId={sessionId ?? null} />
    </div>
  )
}
