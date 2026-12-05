/** Default labels for the public React integration. */
import type { AgentChatLabels } from './types.ts'

/** English defaults when the embedding business supplies no labels. */
export const english: AgentChatLabels = {
  hide: 'Hide conversation',
  move: 'Move conversation with the arrow keys',
  resize: 'Resize conversation with the arrow keys',
  connecting: 'Opening conversation…',
  noSession: 'Select a conversation',
  unavailable: 'Conversation is unavailable',
  notReady: 'Could not open the conversation',
  composerInUse: 'This conversation is open elsewhere',
  openFull: 'Open full conversation',
  navigationFailed: 'Could not open the full conversation',
}
