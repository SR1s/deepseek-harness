/** Controlled workspace panel. Its layout survives editor and Session changes. */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useDrag } from '@use-gesture/react'
import clsx from 'clsx'
import type { FloatRect, Size } from '@deepseek-ai/dsh-client-ui-dockkit'
import {
  Button, IconChevronDownOutlineRegular, IconFullscreenOutlineRegular, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ConversationTarget, Failure } from './Conversation.tsx'
import { controls, fit, initialRect, saveRect } from './layout.ts'
import { useRuntime } from './runtime.tsx'
import { useChatSession } from './session.ts'
import type { AgentChatViewProps, ResizeDirection } from './types.ts'
import css from './panel.module.css'

type Handle = 'move' | ResizeDirection

/** Pointer capture and keyboard movement share the same gesture origin. */
function Grip({ handle, label, rect, change, children }: {
  handle: Handle
  label: string
  rect: FloatRect
  change: (start: FloatRect, handle: Handle, dx: number, dy: number, done: boolean) => void
  children?: ReactNode
}) {
  const start = useRef(rect)
  const bind = useDrag(({ first, last, movement: [dx, dy], event }) => {
    if (event.type.startsWith('key')) {
      event.preventDefault()
      event.stopPropagation()
    }
    if (first) start.current = rect
    change(start.current, handle, dx, dy, last)
  })
  return (
    <div {...bind()} className={handle === 'move' ? css.drag : css.grip}
      data-handle={handle} tabIndex={0} role="group" aria-label={label}
      aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight">
      {children}
    </div>
  )
}

/**
 * Display the official Conversation inside a sized, positioned business container.
 * @param props - Controlled visibility, selection, title and layout preferences.
 * @returns The floating panel, or no DOM when collapsed.
 */
export function AgentChatView(props: AgentChatViewProps) {
  const { open, onOpenChange, sessionId, title, icon, draggable, className } = props
  const { chat, t } = useRuntime()
  const id = sessionId?.trim() ? sessionId as SessionId : undefined
  const { result, retry } = useChatSession(chat, id, open)
  const { handles, key } = controls(props)
  const [layout, setLayout] = useState(() => ({ key, rect: initialRect(props, key) }))
  if (layout.key !== key) setLayout({ key, rect: initialRect(props, key) })
  const [parent, setParent] = useState<Size>()
  const area = useRef<HTMLDivElement>(null)
  const [navigationError, setNavigationError] = useState<SessionId>()

  // Pointer and keyboard constraints need the same pixel bounds before first paint.
  useLayoutEffect(() => {
    const container = area.current
    if (!container) return
    const measure = (): void => {
      setParent({ width: container.clientWidth, height: container.clientHeight })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => { observer.disconnect() }
  }, [open])

  if (!open) return null
  const rect = parent ? fit(layout.rect, parent, props) : layout.rect
  const { x, y, width, height } = rect
  const change = (start: FloatRect, handle: Handle, dx: number, dy: number, done: boolean): void => {
    if (!parent || !parent.width || !parent.height) return
    const next = fit(start, parent, props, handle, dx, dy)
    setLayout({ key, rect: next })
    if (done) saveRect(key, next)
  }
  const collapse = (): void => { onOpenChange(false) }
  const openSession = chat && id ? (): void => {
    try {
      chat.uiWorkspace.openSession(id)
      setNavigationError(undefined)
    } catch {
      setNavigationError(id)
    }
  } : undefined
  const heading = <>{icon}<span className={css.title}>{title}</span></>
  let body: ReactNode
  if (!chat) body = <div className={css.status} role="alert">{t('unavailable')}</div>
  else if (!id) body = <div className={css.status} role="status">{t('empty')}</div>
  else if (result === 'failed') body = <Failure t={t} retry={retry} />
  else if (!result) body = <div className={css.status} role="status">{t('loading')}</div>
  else body = <ConversationTarget chat={chat} reference={result} retry={retry} />

  return (
    <div ref={area} className={css.area}>
      <section aria-label={title} className={clsx(css.panel, className)} style={{ left: x, top: y, width, height }}>
        <header className={css.header}>
          {draggable
            ? <Grip handle="move" rect={rect} change={change} label={t('move')}>{heading}</Grip>
            : <div className={css.heading}>{heading}</div>}
          <Tooltip label={t('open')} portal>
            <Button size="sm" aria-label={t('open')} disabled={!openSession} onClick={openSession}>
              <IconFullscreenOutlineRegular size={16} />
            </Button>
          </Tooltip>
          <Tooltip label={t('collapse')} portal>
            <Button size="sm" aria-label={t('collapse')} onClick={collapse}>
              <IconChevronDownOutlineRegular size={16} />
            </Button>
          </Tooltip>
        </header>
        {id && navigationError === id && <div role="alert">{t('navigation')}</div>}
        {body}
        {handles.map(handle => (
          <Grip key={handle} handle={handle} rect={rect} change={change} label={t(handle)} />
        ))}
      </section>
    </div>
  )
}
