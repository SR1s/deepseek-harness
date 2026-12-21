/** Each Client installation publishes its current runtime and translations in one store. */
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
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
