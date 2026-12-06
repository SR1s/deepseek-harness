/** Localized dictionaries and label resolution for Embedded Agent Chat chrome. */
import type { AgentChatLabels } from './types.ts'

/** Locale namespace registered when the DSH locale service is available. */
export const LOCALE_NAMESPACE = 'embeddedAgentChat'

/** English product copy (sentence case). */
export const en: AgentChatLabels = {
  hide: 'Hide conversation',
  expand: 'Open conversation',
  openFull: 'Open full conversation',
  attaching: 'Connecting to conversation…',
  noSession: 'Select a conversation',
  unavailable: 'Conversation is unavailable',
  sessionError: 'Unable to open conversation',
  occupied: 'This conversation is open elsewhere',
  retry: 'Retry',
  move: 'Move conversation window',
  resize: 'Resize conversation window',
}

/** Simplified Chinese product copy. */
export const zh: AgentChatLabels = {
  hide: '隐藏对话',
  expand: '打开对话',
  openFull: '打开完整会话',
  attaching: '正在连接会话…',
  noSession: '请先选择一个会话',
  unavailable: '对话暂不可用',
  sessionError: '无法打开该会话',
  occupied: '此会话已在其他位置打开',
  retry: '重试',
  move: '移动对话窗口',
  resize: '调整对话窗口大小',
}

/**
 * Resolve complete labels from the active locale language and optional caller overrides.
 * @param language - Active locale tag such as `'zh-CN'` or `'en'`.
 * @param overrides - Partial caller-provided overrides.
 * @returns Complete localized labels for the surface.
 */
export function resolveLabels(
  language: string | undefined,
  overrides?: Partial<AgentChatLabels>,
): AgentChatLabels {
  const base = language?.toLowerCase().startsWith('zh') ? zh : en
  if (overrides === undefined) return base
  return {
    hide: overrides.hide ?? base.hide,
    expand: overrides.expand ?? base.expand,
    openFull: overrides.openFull ?? base.openFull,
    attaching: overrides.attaching ?? base.attaching,
    noSession: overrides.noSession ?? base.noSession,
    unavailable: overrides.unavailable ?? base.unavailable,
    sessionError: overrides.sessionError ?? base.sessionError,
    occupied: overrides.occupied ?? base.occupied,
    retry: overrides.retry ?? base.retry,
    move: overrides.move ?? base.move,
    resize: overrides.resize ?? base.resize,
  }
}
