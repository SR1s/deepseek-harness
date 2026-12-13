/** Each Client installation owns one Runtime store. */
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { Context } from '@deepseek-ai/cordis'
import type { ConversationRenderer } from './conversation/Conversation.tsx'
import { defaultText, type ChatText } from './locales.ts'

/** A generation ends with the injected services or their renderer registration. */
export interface ChatGeneration extends Pick<Context, 'sessions' | 'uiWorkspace'> {
  readonly signal: AbortSignal
  readonly renderer: ConversationRenderer
}

/** Copy can change without replacing a working Session. */
export interface ChatRuntime {
  chat: ChatGeneration | undefined
  t: ChatText
}

/** Initial snapshot while the renderer and conversation services become available. */
export const unavailable: ChatRuntime = { chat: undefined, t: defaultText }
