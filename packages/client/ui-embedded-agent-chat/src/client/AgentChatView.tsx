/** Public React composition for the movable Conversation panel. */
import {
  createContext, useContext, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode,
} from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { initialLayout, layoutKey, saveLayout, type PanelRect } from './layout.ts'
import { Panel } from './Panel.tsx'
import type { ChatGeneration, ChatRuntime, RetainedSession } from './runtime.ts'
import { CHAT_RUNTIME_SOURCE, UNAVAILABLE_CHAT } from './runtime.ts'
import { ChatStatus } from './status.tsx'
import type { AgentChatViewProps } from './types.ts'
import { useRetainedSession } from './useRetainedSession.ts'
import css from './panel.module.css'

const RuntimeContext = createContext<ChatRuntime | undefined>(undefined)
const subscribeUnavailable = () => () => {}
const readUnavailable = () => UNAVAILABLE_CHAT

/**
 * Pass the installed Client Runtime into a business UI tree.
 * @param props - Client composition's Runtime handle and descendant UI.
 * @returns The same descendants with access to Embedded Agent Chat.
 */
export function AgentChatProvider({ runtime, children }: { runtime?: ChatRuntime | undefined; children: ReactNode }) {
  return <RuntimeContext.Provider value={runtime}>{children}</RuntimeContext.Provider>
}

function MountedConversation({ generation, session, retry }: {
  generation: ChatGeneration
  session: RetainedSession
  retry: () => void
}) {
  const id = useId()
  const target = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (target.current === null) return
    return generation.mount({ id, target: target.current, reference: session.reference, retry })
  }, [generation, id, session, retry])

  return <div ref={target} className={css.conversation} />
}

/**
 * Embed the official Chat and Composer for a business-selected Session.
 * @param props - Controlled visibility, selection, title, and interaction options.
 * @returns A bounded panel when open, or null while collapsed.
 */
export function AgentChatView(props: AgentChatViewProps) {
  const runtime = useContext(RuntimeContext)?.[CHAT_RUNTIME_SOURCE]
  const source = useMemo(() => runtime === undefined
    ? { subscribe: subscribeUnavailable, read: readUnavailable }
    : { subscribe: runtime.subscribe.bind(runtime), read: runtime.getSnapshot.bind(runtime) }, [runtime])
  const { generation, t } = useSyncExternalStore(source.subscribe, source.read, readUnavailable)
  const sessionId = props.sessionId ? SessionId(props.sessionId) : undefined
  const { open } = props
  const { result, retry } = useRetainedSession(generation, sessionId, open)

  const key = layoutKey(props)
  const [layout, setLayout] = useState(() => ({ key, rect: initialLayout(props, key) }))
  const current = layout.key === key ? layout : { key, rect: initialLayout(props, key) }
  if (current !== layout) setLayout(current)

  function changeLayout(rect: PanelRect) {
    setLayout({ key, rect })
    saveLayout(key, rect)
  }

  if (!open) return null

  const showFullSession = generation && sessionId && result.state === 'ready'
    ? () => { generation.openSession(sessionId) }
    : undefined

  let content: ReactNode
  if (generation === undefined) {
    content = <ChatStatus state="unavailable" t={t} />
  } else if (sessionId === undefined) {
    content = <ChatStatus state="noSession" t={t} />
  } else if (result.state === 'ready') {
    content = <MountedConversation generation={generation} session={result.session} retry={retry} />
  } else {
    content = <ChatStatus state={result.state} t={t} {...(result.state === 'loading' ? {} : { retry })} />
  }

  return (
    <Panel {...props} rect={current.rect} onLayoutChange={changeLayout} onOpenSession={showFullSession} t={t}>
      {content}
    </Panel>
  )
}
