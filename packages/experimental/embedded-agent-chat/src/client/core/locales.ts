/** Localized dictionaries and label translation helpers for Embedded Agent Chat chrome. */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AgentChatLabels } from './types.ts'

/** Locale namespace registered with the DSH locale service. */
export const LOCALE_NAMESPACE = 'embeddedAgentChat' as const

/** Every localized label key owned by Embedded Agent Chat. */
export type EmbeddedAgentChatLocaleKey = keyof AgentChatLabels

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Embedded Agent Chat chrome and status notices. */
    [LOCALE_NAMESPACE]: EmbeddedAgentChatLocaleKey
  }
}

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

/** Japanese product copy. */
export const ja: AgentChatLabels = {
  hide: '会話を隠す',
  expand: '会話を開く',
  openFull: 'フル会話を開く',
  attaching: '会話に接続中…',
  noSession: '会話を選択してください',
  unavailable: '会話は利用できません',
  sessionError: '会話を開けませんでした',
  occupied: 'この会話は別の場所で開かれています',
  retry: '再試行',
  move: '会話ウィンドウを移動',
  resize: '会話ウィンドウのサイズを変更',
}

/** Spanish product copy. */
export const es: AgentChatLabels = {
  hide: 'Ocultar conversación',
  expand: 'Abrir conversación',
  openFull: 'Abrir conversación completa',
  attaching: 'Conectando con la conversación…',
  noSession: 'Selecciona una conversación',
  unavailable: 'La conversación no está disponible',
  sessionError: 'No se pudo abrir la conversación',
  occupied: 'Esta conversación está abierta en otro lugar',
  retry: 'Reintentar',
  move: 'Mover ventana de conversación',
  resize: 'Cambiar tamaño de la ventana de conversación',
}

/** French product copy. */
export const fr: AgentChatLabels = {
  hide: 'Masquer la conversation',
  expand: 'Ouvrir la conversation',
  openFull: 'Ouvrir la conversation complète',
  attaching: 'Connexion à la conversation…',
  noSession: 'Sélectionnez une conversation',
  unavailable: 'La conversation est indisponible',
  sessionError: 'Impossible d’ouvrir la conversation',
  occupied: 'Cette conversation est ouverte ailleurs',
  retry: 'Réessayer',
  move: 'Déplacer la fenêtre de conversation',
  resize: 'Redimensionner la fenêtre de conversation',
}

/** German product copy. */
export const de: AgentChatLabels = {
  hide: 'Gespräch ausblenden',
  expand: 'Gespräch öffnen',
  openFull: 'Vollständiges Gespräch öffnen',
  attaching: 'Verbindung zum Gespräch wird hergestellt…',
  noSession: 'Gespräch auswählen',
  unavailable: 'Gespräch ist nicht verfügbar',
  sessionError: 'Gespräch konnte nicht geöffnet werden',
  occupied: 'Dieses Gespräch ist an anderer Stelle geöffnet',
  retry: 'Erneut versuchen',
  move: 'Gesprächsfenster verschieben',
  resize: 'Größe des Gesprächsfensters ändern',
}

/** Russian product copy. */
export const ru: AgentChatLabels = {
  hide: 'Скрыть разговор',
  expand: 'Открыть разговор',
  openFull: 'Открыть полный разговор',
  attaching: 'Подключение к разговору…',
  noSession: 'Выберите разговор',
  unavailable: 'Разговор недоступен',
  sessionError: 'Не удалось открыть разговор',
  occupied: 'Этот разговор открыт в другом месте',
  retry: 'Повторить',
  move: 'Переместить окно разговора',
  resize: 'Изменить размер окна разговора',
}

/** Brazilian Portuguese product copy. */
export const pt: AgentChatLabels = {
  hide: 'Ocultar conversa',
  expand: 'Abrir conversa',
  openFull: 'Abrir conversa completa',
  attaching: 'Conectando à conversa…',
  noSession: 'Selecione uma conversa',
  unavailable: 'A conversa está indisponível',
  sessionError: 'Não foi possível abrir a conversa',
  occupied: 'Esta conversa está aberta em outro lugar',
  retry: 'Tentar novamente',
  move: 'Mover janela da conversa',
  resize: 'Redimensionar janela da conversa',
}

/**
 * Translate every label key through a bound DSH locale translator.
 * @param t - Bound translator for {@link LOCALE_NAMESPACE}.
 * @returns Complete localized labels for the active locale.
 */
export function translateLabels(t: TranslateNS<typeof LOCALE_NAMESPACE>): AgentChatLabels {
  return {
    hide: t('hide'),
    expand: t('expand'),
    openFull: t('openFull'),
    attaching: t('attaching'),
    noSession: t('noSession'),
    unavailable: t('unavailable'),
    sessionError: t('sessionError'),
    occupied: t('occupied'),
    retry: t('retry'),
    move: t('move'),
    resize: t('resize'),
  }
}

/**
 * Merge optional caller label overrides over a base localized label dictionary.
 * @param base - Base localized labels from the active locale service or fallback dictionary.
 * @param overrides - Partial caller-provided overrides.
 * @returns Complete localized labels for the surface.
 */
export function mergeLabels(
  base: AgentChatLabels,
  overrides?: Partial<AgentChatLabels>,
): AgentChatLabels {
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
