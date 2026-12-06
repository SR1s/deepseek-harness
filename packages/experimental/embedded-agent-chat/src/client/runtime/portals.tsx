/** Official DSH renderer bridge that portals embedded Conversations into component-owned DOM targets. */
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConversationViewsProps, WorkspaceSelectedHandler } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { createPortal } from 'react-dom'
import css from '../components/chat.module.css'

/** Session-scoped child slot declared by this Runtime's `shell.overlay` registration. */
export const CONVERSATION_SLOT = 'embeddedAgentChat.conversation' as const

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    embeddedAgentChat: unknown
    sidebarChat: unknown
    sidechat: unknown
  }
}

/** Owner props passed from the Runtime overlay to its Session-scoped Conversation slot. */
export interface ConversationBodyOwnerProps {
  readonly unavailableLabel: string
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    /**
     * Session-scoped body owned by the Embedded Agent Chat Runtime.
     * Receives the bound Session scope and official renderer factory seat.
     */
    'embeddedAgentChat.conversation': {
      kind: 'single'
      scope: 'session'
      owner: ConversationBodyOwnerProps
    }
  }
}

/** One active visible embedded chat occurrence waiting to mount official Conversation content. */
export interface PortalOccurrence {
  readonly id: string
  readonly reference: SessionReference
  readonly target: HTMLElement
  readonly occupiedLabel: string
  readonly unavailableLabel: string
}

type OverlayPortalProps = PropsRuntime<'shell.overlay'>
  & PropsRenderSlots<typeof CONVERSATION_SLOT>
  & { readonly usePortals: <T>(select: (items: readonly PortalOccurrence[]) => T) => T }

const ignoreWorkspaceSelected: WorkspaceSelectedHandler = () => Promise.resolve()

function EmbeddedChatViews({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

/**
 * Render the official `conversation.content` factory for a Session bound by `SessionProvider`.
 * @param props - Session runtime props and renderer factory seat.
 * @returns The embedded Conversation view, or a status fallback when the factory is absent.
 */
export function EmbeddedConversationBody({
  useSession,
  renderFactorySlot,
  unavailableLabel,
}: PropsRuntime<typeof CONVERSATION_SLOT> & PropsRenderFactories) {
  const phase = useSession(snapshot => snapshot.openState === 'loading' ? 'settling' : 'active')
  const fallback = <p className={css.statusMessage} role="alert">{unavailableLabel}</p>
  return renderFactorySlot(
    'conversation.content',
    {
      variant: 'embedded',
      phase,
      hero: false,
      onWorkspaceSelected: ignoreWorkspaceSelected,
    },
    {
      slots: { views: EmbeddedChatViews },
      fallback,
    },
  )
}

function PortalEntry({
  occurrence,
  owner,
  isPrimaryForSession,
}: {
  readonly occurrence: PortalOccurrence
  readonly owner: OverlayPortalProps
  readonly isPrimaryForSession: boolean
}) {
  const { SessionProvider, renderSlot, usePanelInfo, useSessionRetainInfo } = owner
  const retainedBy = useSessionRetainInfo(occurrence.reference.sessionId)?.retainedBy
  const mainConversationVisible = usePanelInfo(info => info.activePanelId === null)
  const occupiedByOtherSurface = !isPrimaryForSession
    || (mainConversationVisible && retainedBy?.mainView !== undefined)
    || retainedBy?.sidebarChat !== undefined
    || retainedBy?.sidechat !== undefined

  if (occupiedByOtherSurface) {
    return createPortal(
      <p className={css.statusMessage} role="status">{occurrence.occupiedLabel}</p>,
      occurrence.target,
    )
  }

  return createPortal(
    <SessionProvider session={occurrence.reference}>
      {renderSlot(CONVERSATION_SLOT, { unavailableLabel: occurrence.unavailableLabel })}
    </SessionProvider>,
    occurrence.target,
  )
}

/**
 * Overlay slot occupant that projects official Conversations into visible Window/Dock targets
 * while ensuring at most one editable Composer mounts per Session at a time.
 * @param props - Official overlay runtime hooks, SessionProvider, and active portal occurrences.
 * @returns Portal nodes projected into each visible embedded chat container.
 */
export function EmbeddedConversationPortals(props: OverlayPortalProps) {
  const occurrences = props.usePortals(items => items)
  const claimedSessions = new Set<string>()
  return (
    <>
      {occurrences.map((occurrence) => {
        const sessionId = occurrence.reference.sessionId
        const isPrimaryForSession = !claimedSessions.has(sessionId)
        claimedSessions.add(sessionId)
        return (
          <PortalEntry
            key={occurrence.id}
            occurrence={occurrence}
            owner={props}
            isPrimaryForSession={isPrimaryForSession}
          />
        )
      })}
    </>
  )
}
