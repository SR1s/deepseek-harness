/** Public React integration for the Embedded Agent Chat Runtime. */
export { install, type AgentChatRuntime } from './runtime/install.ts'
export { AgentChatProvider } from './runtime/AgentChatProvider.tsx'
export { AgentChatWindow } from './chat/AgentChatWindow.tsx'
export { AgentChatDock } from './chat/AgentChatDock.tsx'
export type {
  AgentChatController,
  AgentChatLabels,
  AgentChatProps,
  ChatSendInput,
  ChatSendResult,
} from './chat/types.ts'
