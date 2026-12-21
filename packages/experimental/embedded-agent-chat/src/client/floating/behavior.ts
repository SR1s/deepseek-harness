/** Compose the original floating window policy into controlled panel props. */
import { useState } from 'react'
import { IconChevronDownOutlineRegular, IconFullscreenOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatText } from '../locales.ts'
import type { AgentChatViewProps } from '../panel/props.ts'
import { initialRect, layoutStorageKey, saveRect } from './layout.ts'
import type { FloatingAgentChatViewProps } from './props.ts'

/**
 * Keep layout across Session switches and associate navigation feedback with its selection.
 * @param props - Workspace selection, visibility, constraints and layout defaults.
 * @param sessionId - The same exact selection used for retention.
 * @param openSession - Navigation bound to this installation's live workspace, when available.
 * @param t - Current panel translations.
 * @returns The controlled inputs for the panel.
 */
export function useFloatingBehavior(
  props: FloatingAgentChatViewProps,
  sessionId: SessionId | undefined,
  openSession: ((id: SessionId) => void) | undefined,
  t: ChatText,
): AgentChatViewProps {
  const {
    onOpenChange,
    persistenceKey: _key,
    initialPosition: _position,
    initialSize: _size,
    ...panel
  } = props
  const storageKey = layoutStorageKey(props)
  const [layout, setLayout] = useState(() => ({ storageKey, rect: initialRect(props, storageKey) }))
  const [failedNavigationId, setFailedNavigationId] = useState<SessionId>()

  // Switch namespaces before paint without remounting the Session or editor.
  if (layout.storageKey !== storageKey) {
    setLayout({ storageKey, rect: initialRect(props, storageKey) })
  }

  function navigate(id: SessionId, open: (id: SessionId) => void): void {
    try {
      open(id)
    } catch {
      setFailedNavigationId(id)
      return
    }
    setFailedNavigationId(undefined)
  }

  return {
    ...panel,
    rect: layout.rect,
    onRectChange(next, start) {
      // Preserve unedited coordinates and dimensions hidden by temporary bounds.
      const rect = {
        x: next.x === start.x && next.width === start.width ? layout.rect.x : next.x,
        y: next.y === start.y && next.height === start.height ? layout.rect.y : next.y,
        width: next.width === start.width ? layout.rect.width : next.width,
        height: next.height === start.height ? layout.rect.height : next.height,
      }
      setLayout({ storageKey, rect })
      saveRect(storageKey, rect)
    },
    onOutsidePointerDown() {
      onOpenChange(false, 'outside-pointer')
    },
    actions: [
      {
        id: 'open',
        label: t('open'),
        icon: IconFullscreenOutlineRegular,
        onClick: openSession && sessionId ? () => { navigate(sessionId, openSession) } : undefined,
      },
      {
        id: 'collapse',
        label: t('collapse'),
        icon: IconChevronDownOutlineRegular,
        onClick() {
          onOpenChange(false, 'collapse-button')
        },
      },
    ],
    ...(sessionId && failedNavigationId === sessionId && { alert: t('navigation') }),
  }
}
