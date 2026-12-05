/** Official slot renderer contribution for an installed Runtime scope. */
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {
  InjectFace, PropsRenderFactories, PropsRenderSlots, PropsRuntime,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { ConversationViewsProps, WorkspaceSelectedHandler } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { useCallback, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { ChatLabels } from './labels.ts'

/** Distinct child declarations let Cordis scopes register into the same shell independently. */
export type SessionSeat = `embeddedAgentChat.conversation.${string}`

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    [name: SessionSeat]: { kind: 'single'; scope: 'session'; owner: { unavailable: string } }
  }
}

/** One mounted view's request to render its retained Session. */
export interface ConversationOutlet {
  readonly element: HTMLElement
  readonly reference: SessionReference
  readonly id: string
  readonly editor: ObservableSnapshot<boolean>
  readonly elsewhere: ObservableSnapshot<boolean>
}

/** Renderer-bound sources for one Runtime's overlay contribution. */
export interface OverlayInjection {
  readonly seat: SessionSeat
  readonly hooks: {
    readonly embeddedOutlets: ObservableSnapshot<readonly ConversationOutlet[]>
    readonly embeddedMain: ObservableSnapshot<string | undefined>
    readonly embeddedLabels: ObservableSnapshot<ChatLabels>
  }
}

function Status({ text }: { text: string }) {
  return <p role="status" data-embedded-chat-status="">{text}</p>
}

function ChatView({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

const views = { views: ChatView }
const keepSession: WorkspaceSelectedHandler = () => Promise.resolve()

/**
 * Render the registered official Conversation inside this overlay's authorized Session area.
 * @param props - renderer capabilities and the generation's outlet sources.
 * @returns portaled conversations inside business-owned containers.
 */
export function ConversationOverlay(props:
  PropsRuntime<'shell.overlay'> & PropsRenderSlots<SessionSeat> & InjectFace<OverlayInjection>) {
  const { SessionProvider, renderSlot, useEmbeddedOutlets, useEmbeddedMain, useEmbeddedLabels, usePanelInfo, seat } = props
  const outlets = useEmbeddedOutlets(value => value)
  const main = useEmbeddedMain(value => value)
  const labels = useEmbeddedLabels(value => value)
  const mainVisible = usePanelInfo(panel => panel.activePanelId === null)
  return outlets.map(outlet => createPortal(
    <EmbeddedConversation outlet={outlet} blocked={mainVisible && outlet.reference.sessionId === main}
      SessionProvider={SessionProvider} renderSlot={renderSlot} labels={labels} seat={seat} />,
    outlet.element,
    outlet.id,
  ))
}

interface EmbeddedConversationProps extends PropsRenderSlots<SessionSeat> {
  readonly outlet: ConversationOutlet
  readonly blocked: boolean
  readonly seat: SessionSeat
  readonly labels: ChatLabels
}

function EmbeddedConversation({ outlet, blocked, SessionProvider, renderSlot, labels, seat }: EmbeddedConversationProps) {
  const { editor, elsewhere } = outlet
  const subscribe = useCallback((listener: () => void) => {
    const stopEditor = editor.subscribe(listener)
    const stopElsewhere = elsewhere.subscribe(listener)
    return () => { stopEditor(); stopElsewhere() }
  }, [editor, elsewhere])
  const ownsEditor = useSyncExternalStore(subscribe, () => editor.getSnapshot() && !elsewhere.getSnapshot())
  if (blocked || !ownsEditor) return <Status text={labels.occupied} />
  return (
    <SessionProvider session={outlet.reference} empty={() => <Status text={labels.failed} />}>
      {renderSlot(seat, { unavailable: labels.unavailable })}
    </SessionProvider>
  )
}

/**
 * Render the registered Conversation with the Session scope bound by its parent.
 * @param props - renderer-bound factory seat and localized fallback.
 * @returns the official embedded Conversation occurrence.
 */
export function ConversationContent({ renderFactorySlot, unavailable }: PropsRuntime<SessionSeat> & PropsRenderFactories) {
  return renderFactorySlot('conversation.content', { variant: 'embedded', phase: 'active', hero: false, onWorkspaceSelected: keepSession }, {
    slots: views,
    fallback: <Status text={unavailable} />,
  })
}
