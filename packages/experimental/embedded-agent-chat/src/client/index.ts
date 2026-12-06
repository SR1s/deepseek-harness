/** Public API v2 for Embedded Agent Chat: Runtime installation, Provider, Window, and Dock. */
export { apply, install, type AgentChatRuntime } from './runtime/runtime.ts'
export { AgentChatProvider, type AgentChatProviderProps } from './runtime/AgentChatProvider.tsx'
export { AgentChatWindow } from './components/AgentChatWindow.tsx'
export { AgentChatDock } from './components/AgentChatDock.tsx'
export type {
  AgentChatController,
  AgentChatDockProps,
  AgentChatLabels,
  AgentChatSize,
  AgentChatSurfaceProps,
  AgentChatWindowProps,
  ChatSendDelivery,
  ChatSendFailureCode,
  ChatSendInput,
  ChatSendResult,
} from './core/types.ts'
