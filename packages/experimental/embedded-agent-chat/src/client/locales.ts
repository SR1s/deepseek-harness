/** Copy owned by the calling feature's locale. */
export interface AgentChatLabels {
  hide: string
  openFull: string
  unavailable: string
  noSession: string
  loading: string
  failed: string
  occupied: string
  navigationFailed: string
  move: string
  resize: string
}

/** Default copy when a consumer does not supply localized labels. */
export const englishChatLabels: AgentChatLabels = {
  hide: 'Hide conversation',
  openFull: 'Open full conversation',
  unavailable: 'Conversation is unavailable',
  noSession: 'Select a session',
  loading: 'Connecting to the session…',
  failed: 'Could not open the session',
  occupied: 'This session is already open in another conversation',
  navigationFailed: 'Could not open the full conversation',
  move: 'Move conversation',
  resize: 'Resize conversation',
}
