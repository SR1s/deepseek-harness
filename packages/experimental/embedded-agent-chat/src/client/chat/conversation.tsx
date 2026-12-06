/** Shared conversation ownership and official render target. */
import { useCallback, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Connection, failure } from './session-connection.ts'
import { useRuntime } from '../runtime/AgentChatProvider.tsx'
import type { Generation } from '../runtime/install.ts'
import { english } from './locales.ts'
import type { AgentChatController, AgentChatLabels, AgentChatProps } from './types.ts'
import css from './chat.module.css'

/**
 * Bind the mounted chat to the committed Session ID and independent visibility intent.
 * @param props - Controlled target and localized feedback.
 * @param ref - Controller ref for this component mount.
 * @returns The private view inputs for a Window or Dock.
 */
export function useConversation(props: AgentChatProps, ref: React.ForwardedRef<AgentChatController>) {
  const labels = props.labels ?? english
  const [open, setOpen] = useState(false)
  const [navigationFailed, setNavigationFailed] = useState(false)
  const [ready, setReady] = useState<{ owner: Connection; usable: boolean }>()
  const connection = useRef<Connection | null>(null)
  const committed = useRef<{ id: SessionId | null; get: () => Generation | null } | null>(null)
  const { generation, get } = useRuntime()
  const id = props.sessionId as SessionId | null

  const release = useCallback(() => {
    connection.current?.dispose()
    connection.current = null
  }, [])

  const acquire = useCallback(
    (target: SessionId, current: Generation): Connection => {
      const existing = connection.current
      if (existing?.id === target && existing.generation === current) return existing
      release()
      const owner = new Connection(current, target)
      connection.current = owner
      void owner.ready.then((result) => {
        if (connection.current === owner && !current.signal.aborted) {
          const snapshot = 'binding' in result ? result.binding.session.getSnapshot() : null
          setReady({ owner, usable: snapshot?.openState === 'open' && !snapshot.removed })
        }
      })
      return owner
    },
    [release],
  )

  useLayoutEffect(() => {
    committed.current = { id, get }
    return () => {
      committed.current = null
      release()
    }
  }, [get, id, release])

  useLayoutEffect(() => {
    if (open && id !== null && generation !== null && !generation.signal.aborted) acquire(id, generation)
  }, [acquire, generation, id, open])

  const reveal = useCallback(() => {
    if (committed.current === null) return
    setNavigationFailed(false)
    setOpen(true)
  }, [])

  const hide = useCallback(() => {
    if (committed.current !== null) setOpen(false)
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      open: reveal,
      hide,
      async send(input) {
        const target = committed.current
        if (target === null) return failure('cancelled', null)
        reveal()
        if (input.signal?.aborted === true) return failure('cancelled', target.id)
        if (input.text.trim() === '') return failure('invalid-message', target.id)
        const runtime = target.get()
        if (runtime === null || runtime.signal.aborted) return failure('unavailable', target.id)
        if (target.id === null) return failure('no-session', null)
        return acquire(target.id, runtime).send(input)
      },
    }),
    [acquire, hide, reveal],
  )

  const owner = ready?.owner
  const current = owner?.id === id && owner.generation === generation ? ready : undefined

  const openFull = () => {
    if (id === null || generation === null) return
    try {
      generation.openSession(id)
      hide()
    } catch {
      setNavigationFailed(true)
    }
  }

  let message: string | undefined
  if (generation === null) message = labels.unavailable
  else if (id === null) message = labels.noSession
  else if (current === undefined) message = labels.connecting
  else if (!current.usable) message = labels.notReady
  return {
    open,
    hide,
    reveal,
    navigationFailed,
    openFull,
    labels,
    message,
    owner: current?.usable ? current.owner : undefined,
    canNavigate: current?.usable === true,
    error: generation === null || current?.usable === false,
  }
}

/**
 * Supply a committed portal target for the Runtime's registered Conversation.
 * @param props - Active Session owner and localized composer-availability label.
 * @returns The view's conversation body.
 */
export function ConversationBody({
  owner,
  labels,
  message,
  error,
}: {
  owner: Connection | undefined
  labels: AgentChatLabels
  message: string | undefined
  error: boolean
}) {
  const id = useId()
  const target = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    if (owner?.reference === undefined || target.current === null) return
    return owner.generation.show({
      id,
      reference: owner.reference,
      target: target.current,
      busyLabel: labels.composerInUse,
    })
  }, [id, labels.composerInUse, owner])
  return (
    <div ref={target} className={css.content}>
      {message === undefined ? null : (
        <p role={error ? 'alert' : 'status'} className={css.feedback}>
          {message}
        </p>
      )}
    </div>
  )
}
