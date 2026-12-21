/** The Plugins page consumes the same public component as external workspaces. */
import type { Context } from '@deepseek-ai/cordis'
import { pluginsChatTitle } from './locales.ts'
import { PluginsChat } from './PluginsChat.tsx'

/**
 * Register a sibling overlay for each shell declaration in this scope.
 * @param ctx - Client scope with slots, the Session hooks and the public chat service.
 */
export function pluginsChatInjection(ctx: Context): void {
  const { FloatingAgentChatView } = ctx.embeddedAgentChat
  const title = pluginsChatTitle(ctx)

  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'embedded-agent-chat.plugins',
    inject: () => ({ FloatingAgentChatView, hooks: { title } }),
  }, PluginsChat))
}
