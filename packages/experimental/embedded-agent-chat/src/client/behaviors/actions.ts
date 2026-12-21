/** Title bar actions and collapse requests for a workspace-controlled window. */
import { useState } from 'react'
import { IconChevronDownOutlineRegular, IconFullscreenOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatText } from '../locales.ts'
import type { AgentChatAction } from '../panel/props.ts'

/** The workspace decides whether to honor each request. */
export type OpenChangeHandler = (open: boolean, reason: 'collapse-button' | 'outside-pointer') => void

/**
 * Request collapse with the initiating interaction.
 * @param onOpenChange - Workspace visibility handler.
 * @param t - Localized panel text.
 * @returns The title bar action and the outside press handler.
 */
export function collapseBehavior(
  onOpenChange: OpenChangeHandler,
  t: ChatText,
): { action: AgentChatAction; onOutsidePointerDown: () => void } {
  const action: AgentChatAction = {
    id: 'collapse',
    label: t('collapse'),
    icon: IconChevronDownOutlineRegular,
    onClick() {
      onOpenChange(false, 'collapse-button')
    },
  }
  return {
    action,
    onOutsidePointerDown() {
      onOpenChange(false, 'outside-pointer')
    },
  }
}

/**
 * Keep failure feedback with the selected Session until navigation succeeds.
 * @param sessionId - The selection used for retention.
 * @param openSession - Navigation bound to the current workspace, when available.
 * @param t - Localized panel text.
 * @returns The navigation action and any message for the current selection.
 */
export function useSessionNavigation(
  sessionId: SessionId | undefined,
  openSession: ((id: SessionId) => void) | undefined,
  t: ChatText,
): { action: AgentChatAction; alert?: string } {
  const [failedNavigationId, setFailedNavigationId] = useState<SessionId>()

  function navigate(id: SessionId, open: (id: SessionId) => void): void {
    try {
      open(id)
    } catch {
      setFailedNavigationId(id)
      return
    }
    setFailedNavigationId(undefined)
  }

  const action: AgentChatAction = {
    id: 'open',
    label: t('open'),
    icon: IconFullscreenOutlineRegular,
    onClick: openSession && sessionId ? () => { navigate(sessionId, openSession) } : undefined,
  }
  return { action, ...(sessionId && failedNavigationId === sessionId && { alert: t('navigation') }) }
}
