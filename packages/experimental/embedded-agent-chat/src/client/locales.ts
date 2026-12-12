/** Panel chrome and recovery messages. The Conversation owns its own copy. */
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots'

/** Chinese is also available before the Client locale service is installed. */
export const zh = {
  open: '打开完整会话',
  collapse: '收起',
  move: '用方向键移动面板',
  retry: '重试',
  empty: '请选择一个会话',
  loading: '正在连接会话…',
  failed: '无法打开会话，请检查会话是否存在后重试。',
  unavailable: '对话服务暂不可用，请检查插件是否已启用。',
  navigation: '无法跳转，请重新打开完整会话。',
  top: '调整上边缘',
  bottom: '调整下边缘',
  left: '调整左边缘',
  right: '调整右边缘',
  'top-left': '调整左上角',
  'top-right': '调整右上角',
  'bottom-left': '调整左下角',
  'bottom-right': '调整右下角',
}

/** English fallback for other Client locales. */
export const en: Record<keyof typeof zh, string> = {
  open: 'Open full session',
  collapse: 'Collapse',
  move: 'Move panel with arrow keys',
  retry: 'Retry',
  empty: 'Select a session',
  loading: 'Connecting to session…',
  failed: 'Could not open the session. Check that it exists and try again.',
  unavailable: 'Chat unavailable. Check that the plugin is enabled.',
  navigation: 'Could not navigate. Try opening the full session again.',
  top: 'Resize top edge',
  bottom: 'Resize bottom edge',
  left: 'Resize left edge',
  right: 'Resize right edge',
  'top-left': 'Resize top left corner',
  'top-right': 'Resize top right corner',
  'bottom-left': 'Resize bottom left corner',
  'bottom-right': 'Resize bottom right corner',
}

/** Translation limited to panel copy. */
export type ChatText = Translate<keyof typeof zh>

/**
 * Read panel copy without a locale binding.
 * @param key - Panel message key.
 * @returns The built-in Chinese message.
 */
export const defaultText: ChatText = key => zh[key]

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    embeddedAgentChat: keyof typeof zh
  }
}
