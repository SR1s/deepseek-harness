/** Embedded view dictionaries, with wording overrides supplied by consuming plugins. */
import type { AgentChatLabels } from './types.ts'

const english: AgentChatLabels = {
  hide: 'Hide chat',
  expand: 'Open chat',
  openFull: 'Open full conversation',
  unavailable: 'Chat is unavailable',
  noSession: 'Select a session to start',
  attaching: 'Connecting to the session…',
  sessionError: 'Unable to open this session',
  retry: 'Retry',
  openFullError: 'Unable to open the full conversation',
  move: 'Move chat window with the arrow keys',
  resize: 'Resize chat with the arrow keys',
  composerBusy: 'This session is open in another conversation',
}

const chinese: AgentChatLabels = {
  hide: '收起对话',
  expand: '展开对话',
  openFull: '打开完整会话',
  unavailable: '对话暂不可用',
  noSession: '请先选择会话',
  attaching: '正在连接会话…',
  sessionError: '无法打开此会话',
  retry: '重试',
  openFullError: '无法打开完整会话',
  move: '用方向键移动聊天窗口',
  resize: '用方向键调整聊天大小',
  composerBusy: '此会话已在另一个对话中打开',
}

/**
 * Resolve the host document's language with optional business wording.
 * @param overrides - localized labels supplied by the consumer.
 * @returns the complete labels for this render.
 */
export function chatLabels(overrides?: Partial<AgentChatLabels>): AgentChatLabels {
  const lang = typeof document === 'undefined' ? '' : document.documentElement.lang
  return { ...(lang.toLowerCase().startsWith('zh') ? chinese : english), ...overrides }
}
