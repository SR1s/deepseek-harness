/** Accessible, parent-bounded floating panel without Session ownership. */
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useDrag } from '@use-gesture/react'
import clsx from 'clsx'
import { Button, IconCloseOutlineRegular, IconRightUpOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  adjustLayout, fitLayout, RESIZE_DIRECTIONS, sameLayout, type PanelOperation, type PanelRect,
} from './layout.ts'
import type { ChatTranslate } from './locales.ts'
import type { AgentChatViewProps } from './types.ts'
import css from './panel.module.css'

type PanelProps = AgentChatViewProps & {
  rect: PanelRect
  onLayoutChange: (rect: PanelRect) => void
  onOpenSession: (() => void) | undefined
  t: ChatTranslate
  children: ReactNode
}

const ARROWS: Readonly<Record<string, readonly [number, number] | undefined>> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
}

/**
 * Measure the positioning space, render the panel, and settle interactive geometry.
 * @param props - Business options, current geometry, and panel content.
 * @returns Panel and its enabled pointer and keyboard controls.
 */
export function Panel(props: PanelProps) {
  const { rect, onLayoutChange, onOpenSession, onOpenChange, draggable, resizable, title, icon, className, t, children } = props
  const space = useRef<HTMLDivElement>(null)
  const [parent, setParent] = useState<{ width: number; height: number }>()
  const [preview, setPreview] = useState<PanelRect>()
  const titleId = useId()

  useLayoutEffect(() => {
    const element = space.current
    if (element === null) return
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element
      setParent(previous => previous?.width === width && previous.height === height ? previous : { width, height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [])

  const current = parent === undefined ? undefined : fitLayout(rect, parent, props)
  const displayed = parent === undefined ? undefined : fitLayout(preview ?? rect, parent, props)
  const resizeDirections = resizable === true
    ? RESIZE_DIRECTIONS
    : RESIZE_DIRECTIONS.filter(direction => Array.isArray(resizable) && resizable.includes(direction))
  const bindGesture = useDrag(({ args, canceled, event, last, memo, movement: [x, y] }) => {
    if (current === undefined || parent === undefined || space.current === null) return
    const [operation] = args as [PanelOperation]
    const element = space.current
    // use-gesture returns the previous handler result as memo for this drag.
    const origin = (memo as PanelRect | undefined) ?? current
    if (canceled || event.type === 'pointercancel' || event.type === 'lostpointercapture') {
      setPreview(undefined)
      return origin
    }
    const bounds = element.getBoundingClientRect()
    const delta = {
      x: bounds.width === 0 ? x : x * element.clientWidth / bounds.width,
      y: bounds.height === 0 ? y : y * element.clientHeight / bounds.height,
    }
    const next = adjustLayout(origin, operation, delta, parent, props)
    if (!last) {
      setPreview(next)
    } else {
      setPreview(undefined)
      if (!sameLayout(current, next)) onLayoutChange(next)
    }
    return origin
  }, { filterTaps: true, pointer: { keys: false } })

  const bind = (operation: PanelOperation) => bindGesture(operation)

  function handleArrow(event: KeyboardEvent, operation: PanelOperation) {
    const direction = ARROWS[event.key]
    if (direction === undefined || current === undefined || parent === undefined) return
    event.preventDefault()
    const step = event.shiftKey ? 1 : 10
    const [x, y] = direction
    const next = adjustLayout(current, operation, { x: x * step, y: y * step }, parent, props)
    if (!sameLayout(current, next)) onLayoutChange(next)
  }

  function collapse() {
    onOpenChange(false)
  }

  return (
    <div className={css.space} ref={space}>
      <section
        className={clsx(css.panel, className)}
        aria-labelledby={titleId}
        data-embedded-agent-chat=""
        style={displayed === undefined ? { visibility: 'hidden' } : {
          left: displayed.x, top: displayed.y, width: displayed.width, height: displayed.height,
        }}
      >
        <header className={css.header}>
          <div
            className={clsx(css.title, draggable && css.dragHandle)}
            {...(draggable ? bind('move') : {})}
            role={draggable ? 'group' : undefined}
            aria-label={draggable ? t('move') : undefined}
            tabIndex={draggable ? 0 : undefined}
            onKeyDown={draggable ? (event) => { handleArrow(event, 'move') } : undefined}
          >
            {icon === undefined ? null : <span className={css.icon} aria-hidden="true">{icon}</span>}
            <span id={titleId} className={css.titleText}>{title}</span>
          </div>
          <Button variant="ghost" size="sm" aria-label={t('openSession')} title={t('openSession')} onClick={onOpenSession} disabled={onOpenSession === undefined}>
            <IconRightUpOutlineRegular size={16} />
          </Button>
          <Button variant="ghost" size="sm" aria-label={t('collapse')} title={t('collapse')} onClick={collapse}>
            <IconCloseOutlineRegular size={16} />
          </Button>
        </header>
        <div className={css.content}>{children}</div>
        {resizeDirections.map(direction => (
          <button
            {...bind(direction)}
            key={direction}
            type="button"
            className={css.resizeHandle}
            data-direction={direction}
            aria-label={t(direction)}
            onKeyDown={(event) => { handleArrow(event, direction) }}
          />
        ))}
      </section>
    </div>
  )
}
