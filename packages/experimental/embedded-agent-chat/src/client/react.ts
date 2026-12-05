/** Public React entry for DSH businesses embedding a controlled Session. */
export { install, type AgentChatRuntime } from './runtime/install.ts'
export { AgentChatProvider } from './runtime/provider.tsx'
export { AgentChatWindow } from './view/window.tsx'
export { AgentChatDock } from './view/dock.tsx'
export type { AgentChatController, AgentChatProps, ChatSendInput, ChatSendResult } from './types.ts'
