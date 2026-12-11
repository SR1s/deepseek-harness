/** Panel copy and accessible names, with English fallback outside DSH. */
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots'

/** English panel copy and the fallback outside an installed Runtime. */
export const en = {
  collapse: 'Collapse chat',
  openSession: 'Open full session',
  unavailable: 'Embedded chat is unavailable.',
  noSession: 'Select a session to start.',
  loading: 'Connecting to session…',
  missingSession: 'This session could not be found.',
  failed: 'Could not load the session.',
  retry: 'Retry',
  move: 'Move chat panel with the arrow keys',
  top: 'Resize top edge with the arrow keys',
  bottom: 'Resize bottom edge with the arrow keys',
  left: 'Resize left edge with the arrow keys',
  right: 'Resize right edge with the arrow keys',
  'top-left': 'Resize top-left corner with the arrow keys',
  'top-right': 'Resize top-right corner with the arrow keys',
  'bottom-left': 'Resize bottom-left corner with the arrow keys',
  'bottom-right': 'Resize bottom-right corner with the arrow keys',
}

/** Simplified Chinese panel copy. */
export const zh: typeof en = {
  collapse: '收起对话',
  openSession: '打开完整会话',
  unavailable: '嵌入式对话暂不可用。',
  noSession: '请选择会话。',
  loading: '正在连接会话…',
  missingSession: '找不到此会话。',
  failed: '无法加载会话。',
  retry: '重试',
  move: '用方向键移动对话面板',
  top: '用方向键调整上边缘',
  bottom: '用方向键调整下边缘',
  left: '用方向键调整左边缘',
  right: '用方向键调整右边缘',
  'top-left': '用方向键调整左上角',
  'top-right': '用方向键调整右上角',
  'bottom-left': '用方向键调整左下角',
  'bottom-right': '用方向键调整右下角',
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'embeddedAgentChat': keyof typeof en
  }
}

/** Read panel copy in the current DSH locale or from the bundled fallback. */
export type ChatTranslate = Translate<keyof typeof en>
