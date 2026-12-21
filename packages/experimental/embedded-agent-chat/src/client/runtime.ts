/** Each Client installation publishes its current runtime and translations in one store. */
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Context } from '@deepseek-ai/cordis'
import type { ConversationRenderer } from './conversation/Conversation.tsx'
import { defaultText, type ChatText } from './locales.ts'

/** One runtime binds the services and renderer for a single generation. */
export interface ChatRuntime extends Pick<Context, 'sessions' | 'uiWorkspace'> {
  readonly signal: AbortSignal
  readonly renderer: ConversationRenderer
}

/** Translations can change independently of the current runtime. */
export interface AgentChatDependencies {
  runtime: ChatRuntime | undefined
  t: ChatText
}

/** Initial snapshot while the renderer and conversation services become available. */
export const unavailable: AgentChatDependencies = { runtime: undefined, t: defaultText }

/**
 * Match the same Session for retention and navigation.
 * @param id - Workspace selection. Only blank input clears it.
 * @returns The original nonblank ID, including any surrounding spaces.
 */
export function selectedSessionId(id: string | null | undefined): SessionId | undefined {
  return id?.trim() ? SessionId(id) : undefined
}
