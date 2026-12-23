/** Follow the selected sidebar page and the main view’s Session. */
import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { HostObservable, InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './PluginsChat.module.css'

type PluginsChatProps = Pick<PropsRuntime<'shell.overlay'>, 'useSessions'>
  & Pick<Context['embeddedAgentChat'], 'CodexAgentChatViewDock'>
  & InjectFace<{
    hooks: {
      title: HostObservable<string>
      sidebarPage: HostObservable<MainPanelId | null>
    }
  }>

/**
 * Match the selected main panel to a sidebar registration, even when the sidebar is collapsed.
 * @param props - Shell selectors, localized title and public Dock.
 * @returns A fresh launcher for each sidebar page, or nothing outside those pages.
 */
export function PluginsChat({ useSidebarPage, ...chat }: PluginsChatProps) {
  const panelId = useSidebarPage(id => id)
  if (panelId === null) return null
  return <PluginsChatView key={panelId} {...chat} />
}

function PluginsChatView({ useSessions, useTitle, CodexAgentChatViewDock }: Omit<PluginsChatProps, 'useSidebarPage'>) {
  const title = useTitle(text => text)
  const sessionId = useSessions(list =>
    Object.values(list.byId).find(row => (row.retainedBy.mainView ?? 0) > 0)?.id)

  return (
    <div className={css.container}>
      <CodexAgentChatViewDock sessionId={sessionId ?? null} title={title} />
    </div>
  )
}
