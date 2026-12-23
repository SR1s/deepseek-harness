/** Sidebar plugin pages consume the same public component as external workspaces. */
import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import { pluginsChatTitle } from './locales.ts'
import { PluginsChat } from './PluginsChat.tsx'

const panelList = 'sidebar.panellist'

/**
 * @param ctx - Client scope supplying the layout selection and live slot registrations.
 * @returns The selected panel ID while it has a left sidebar entry, otherwise null.
 */
function sidebarPage(ctx: Context): HostObservable<MainPanelId | null> {
  const { panelInfo } = ctx.layout
  const { slots } = ctx
  return {
    getSnapshot() {
      const { activePanelId } = panelInfo.getSnapshot()
      if (activePanelId === null) return null
      const [list] = slots.snapshot(panelList)
      return list?.type === 'slot' && list.occupants.some(item => item.active && item.id === activePanelId)
        ? activePanelId
        : null
    },
    subscribe(notify) {
      const offPanel = panelInfo.subscribe(notify)
      const offList = ctx.on('slots/changed', (key) => {
        if (key === panelList) notify()
      })
      return () => {
        offList()
        offPanel()
      }
    },
  }
}

/**
 * Register a sibling overlay for each shell declaration in this scope.
 * @param ctx - Client scope with slots, the Session hooks and the public chat service.
 */
export function pluginsChatInjection(ctx: Context): void {
  const { CodexAgentChatViewDock } = ctx.embeddedAgentChat
  const hooks = { title: pluginsChatTitle(ctx), sidebarPage: sidebarPage(ctx) }

  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'embedded-agent-chat.plugins',
    inject: () => ({ CodexAgentChatViewDock, hooks }),
  }, PluginsChat))
}
