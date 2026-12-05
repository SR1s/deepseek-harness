/** DSH Client plugin entry for Embedded Agent Chat. */
import type { Context } from '@deepseek-ai/cordis'
import { install, type AgentChatRuntime } from './runtime/install.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Runtime handle supplied by the standalone Client plugin. */
    embeddedAgentChat: AgentChatRuntime
  }
}

/**
 * Publish an installed Runtime to dependent DSH Client plugins.
 * @param ctx - the Client plugin's Cordis scope.
 */
export function apply(ctx: Context): void {
  ctx.provide('embeddedAgentChat', install(ctx))
}
