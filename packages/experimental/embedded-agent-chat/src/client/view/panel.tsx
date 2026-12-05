/** Session presentation shared by the floating Window and the anchored Dock. */
import {
  useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref,
} from 'react'
import { flushSync } from 'react-dom'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { labelsFor, type ChatLabels } from '../runtime/labels.ts'
import type { RuntimeGeneration } from '../runtime/install.ts'
import { useRuntime } from '../runtime/provider.tsx'
import type { AgentChatController } from '../types.ts'
import { ChatSession, sendFailure } from './session.ts'
import css from './surfaces.module.css'

interface Mount {
  active: boolean
  shown: boolean
  id: SessionId | null
  generation: RuntimeGeneration | undefined
  target: ChatSession | undefined
}

interface Connection {
  readonly owner: ChatSession
  readonly status: ChatSession['status']
  readonly reference: SessionReference | undefined
}

interface ChatView {
  readonly shown: boolean
  readonly labels: ChatLabels
  readonly generation: RuntimeGeneration | undefined
  readonly reference: SessionReference | undefined
  readonly status: 'unavailable' | 'noSession' | 'loading' | 'ready' | 'failed'
  readonly navigationFailed: boolean
  readonly open: () => void
  readonly hide: () => void
  readonly retry: () => void
  readonly openFull: () => void
}

/**
 * Bind presentation and imperative commands to one committed React mount.
 * @param ref - optional controller destination.
 * @param sessionId - the caller's exact session selection.
 * @returns the private presentation model.
 */
export function useChat(ref: Ref<AgentChatController> | undefined, sessionId: SessionId | null): ChatView {
  const runtime = useRuntime()
  const generation = runtime.status === 'available' ? runtime.generation : undefined
  const labels = runtime.status === 'available' ? runtime.labels : labelsFor(typeof navigator === 'undefined' ? 'en' : navigator.language)
  const [shown, setShown] = useState(false)
  const [connection, setConnection] = useState<Connection>()
  const [navigationFailed, setNavigationFailed] = useState(false)
  const owner = useRef<Mount | null>(null)
  const display = useRef(false)

  useLayoutEffect(() => {
    const mount: Mount = { active: true, shown: display.current, id: null, generation: undefined, target: undefined }
    owner.current = mount
    return () => {
      mount.active = false
      owner.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const mount = owner.current
    if (mount === null) return
    mount.id = sessionId
    mount.generation = generation
    setConnection(undefined)
    setNavigationFailed(false)
    if (generation === undefined || generation.signal.aborted || sessionId === null) return

    const target = new ChatSession(generation, sessionId, () => {
      if (mount.active && mount.target === target) {
        setConnection({ owner: target, status: target.status, reference: target.reference })
      }
    })
    mount.target = target
    if (mount.shown) target.acquire()
    return () => {
      mount.target = undefined
      target.dispose()
    }
  }, [generation, sessionId])

  function openMount(mount: Mount): void {
    if (!mount.active) return
    display.current = true
    mount.shown = true
    setShown(true)
    mount.target?.acquire()
  }

  function hideMount(mount: Mount): void {
    if (!mount.active) return
    display.current = false
    mount.shown = false
    setShown(false)
  }

  useImperativeHandle(ref, () => {
    const mount = owner.current
    if (mount === null) throw new Error('Embedded Agent Chat controller requires a committed mount')
    return {
      open: () => { openMount(mount) },
      hide: () => { hideMount(mount) },
      send(input) {
        const { id, target, generation: current } = mount
        if (!mount.active) return Promise.resolve(sendFailure('cancelled', id))
        openMount(mount)
        if (current === undefined || current.signal.aborted) {
          return Promise.resolve(sendFailure('unavailable', id))
        }
        if (id === null || target === undefined) return Promise.resolve(sendFailure('no-session', id))
        if (input.text.trim() === '') return Promise.resolve(sendFailure('invalid-message', id))
        return target.send(input)
      },
    }
  }, [])

  function open() {
    if (owner.current !== null) openMount(owner.current)
  }

  function hide() {
    if (owner.current !== null) hideMount(owner.current)
  }

  function retry() {
    const target = owner.current?.target
    target?.reset()
    target?.acquire()
  }

  function openFull() {
    const mount = owner.current
    const target = mount?.target
    if (mount === null || target === undefined || target.generation.signal.aborted) return
    flushSync(() => { hideMount(mount) })
    try {
      target.generation.openFull(target.id)
      target.reset()
    } catch (_navigationError) {
      openMount(mount)
      setNavigationFailed(true)
    }
  }

  const selected = connection?.owner.generation === generation && connection?.owner.id === sessionId
    ? connection : undefined
  const status = generation === undefined ? 'unavailable'
    : sessionId === null ? 'noSession' : selected?.status ?? 'loading'
  return { shown, labels, generation, status, reference: selected?.reference, navigationFailed, open, hide, retry, openFull }
}


function ConversationBody({ reference, generation }: {
  readonly reference: SessionReference
  readonly generation: RuntimeGeneration
}) {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const id = useId()
  useLayoutEffect(() => {
    if (element !== null) return generation.present(element, reference, id)
  }, [element, generation, reference, id])
  return <div className={css.conversation} ref={setElement} />
}

/**
 * Render the header and official Conversation outlet or local status.
 * @param props - private presentation model, title and optional move control.
 * @returns the shared Window and Dock contents.
 */
export function ChatPanel({ chat, title, titleId, move }: {
  readonly chat: ChatView
  readonly title: string
  readonly titleId: string
  readonly move?: ReactNode
}) {
  const { labels, status, reference, generation, navigationFailed, retry, openFull, hide } = chat
  const text = status === 'ready' ? undefined : labels[status]
  const canNavigate = reference !== undefined
  return (
    <>
      <header className={css.header}>
        {move}
        <span id={titleId} className={css.title}>{title}</span>
        <button type="button" className={css.action} onClick={openFull} disabled={!canNavigate}
          aria-label={labels.full} title={labels.full}><span aria-hidden="true">↗</span></button>
        <button type="button" className={css.action} onClick={hide} aria-label={labels.hide} title={labels.hide}>
          <span aria-hidden="true">−</span>
        </button>
      </header>
      {navigationFailed && <p role="alert" className={css.notice}>{labels.navigationFailed}</p>}
      {reference !== undefined && generation !== undefined && <ConversationBody reference={reference} generation={generation} />}
      {text !== undefined && (
        <div className={css.state}>
          <p role={status === 'unavailable' || status === 'failed' ? 'alert' : 'status'}>{text}</p>
          {status === 'failed' && <button type="button" onClick={retry}>{labels.retry}</button>}
        </div>
      )}
    </>
  )
}
