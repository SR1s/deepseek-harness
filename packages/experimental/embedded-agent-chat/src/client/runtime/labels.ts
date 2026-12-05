/** Copy used by the embedded surfaces, including their provider-free fallback. */
const en = {
  hide: 'Hide conversation',
  full: 'Open full conversation',
  move: 'Move conversation with the arrow keys',
  resize: 'Resize conversation with the arrow keys',
  noSession: 'Select a conversation',
  loading: 'Opening conversation…',
  unavailable: 'Conversation is unavailable',
  failed: 'Could not open this conversation',
  retry: 'Retry',
  occupied: 'This conversation is open elsewhere',
  navigationFailed: 'Could not open the full conversation',
}
const zh: typeof en = {
  hide: '收起会话',
  full: '打开完整会话',
  move: '使用方向键移动会话',
  resize: '使用方向键调整会话大小',
  noSession: '请选择一个会话',
  loading: '正在打开会话…',
  unavailable: '会话暂不可用',
  failed: '无法打开此会话',
  retry: '重试',
  occupied: '此会话已在其他位置打开',
  navigationFailed: '无法打开完整会话',
}

/** Localized copy consumed by the private views. */
export type ChatLabels = typeof en

/**
 * Resolve labels with English fallback.
 * @param language - active Client locale.
 * @returns stable labels for the locale.
 */
export function labelsFor(language: string): ChatLabels {
  return language.toLowerCase().startsWith('zh') ? zh : en
}
