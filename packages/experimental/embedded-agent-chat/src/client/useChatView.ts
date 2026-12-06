/** Link a view's committed React lifetime to the Session it owns. */
import { useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useChatRuntime } from './AgentChatRuntimeProvider.tsx'
import { ChatSession } from './session.ts'
import type { ChatRuntime } from './runtime.ts'
import type { AgentChatViewProps, ChatSendInput, ChatSendResult } from './types.ts'

const unsubscribed = () => () => {}
const absent = () => undefined

interface ChatView {
  visible: boolean
  open: () => void
  hide: () => void
  runtime: ChatRuntime | undefined
  sessionId: AgentChatViewProps['sessionId']
  session: ChatSession | undefined
  view: ReturnType<ChatSession['getSnapshot']> | undefined
}

/**
 * Manage visibility and the Session owned by one mounted view.
 * @param props - the business's controlled Session and ref.
 * @returns the visibility, attached Session, and actions needed by the view.
 */
export function useChatView(props: Pick<AgentChatViewProps, 'ref' | 'sessionId'>): ChatView {
  const { ref, sessionId } = props
  const runtime = useChatRuntime()
  const [visible, setVisible] = useState(false)
  const [session, setSession] = useState<ChatSession>()
  const target = useRef({ runtime, sessionId, session })
  const mount = useRef<{ active: boolean } | null>(null)

  useLayoutEffect(() => {
    const current = { active: true }
    mount.current = current
    return () => {
      current.active = false
      mount.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const next = runtime !== undefined && sessionId !== null ? new ChatSession(runtime, sessionId) : undefined
    target.current = { runtime, sessionId, session: next }
    setSession(next)
    return () => {
      next?.dispose()
    }
  }, [runtime, sessionId])

  const current = session?.runtime === runtime && session?.id === sessionId ? session : undefined
  const view = useSyncExternalStore(current?.subscribe ?? unsubscribed, current?.getSnapshot ?? absent, absent)

  useLayoutEffect(() => {
    if (visible && current !== undefined) void current.connect()
  }, [visible, current])

  function open(): void {
    setVisible(true)
  }
  function hide(): void {
    setVisible(false)
  }

  useImperativeHandle(ref, () => {
    const owner = mount.current
    return {
      open() {
        if (owner?.active) open()
      },
      hide() {
        if (owner?.active) hide()
      },
      async send(input: ChatSendInput): Promise<ChatSendResult> {
        const captured = target.current
        if (!owner?.active) return { ok: false, code: 'cancelled', sessionId: captured.sessionId }
        open()
        if (captured.runtime === undefined || captured.runtime.signal.aborted) {
          return { ok: false, code: 'unavailable', sessionId: captured.sessionId }
        }
        if (captured.session === undefined) return { ok: false, code: 'no-session', sessionId: null }
        return captured.session.send(input)
      },
    }
  }, [])

  return { visible, open, hide, runtime, sessionId, session: current, view }
}
