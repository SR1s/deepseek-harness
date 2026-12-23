/** Session retention outlives the visible panel and its gesture state. */
import { useEffect, useId, useSyncExternalStore, type PropsWithChildren } from 'react'
import clsx from 'clsx'
import { Button, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { SessionContent } from '../conversation/SessionContent.tsx'
import type { AgentChatDependencies } from '../runtime.ts'
import { useChatSession } from '../conversation/session.ts'
import { Grip, usePanelLayout } from './panel-layout.tsx'
import type { AgentChatAction, AgentChatViewInternalProps, AgentChatViewProps } from './props.ts'
import css from './panel.module.css'

// React capture follows portals. A press in any panel belongs to that panel,
// so sibling panels ignore it too. No DOM nodes or panel instances are retained.
const panelPresses = new WeakSet<PointerEvent>()

/**
 * Bind the view once per installation. Session retention continues while the editor is hidden.
 * @param store - Runtime and translations for this installation.
 * @returns The controlled view exposed to workspace plugins.
 */
export function agentChatViewFor(store: ObservableSnapshot<AgentChatDependencies>) {
  const subscribe = store.subscribe.bind(store)
  const getSnapshot = store.getSnapshot.bind(store)

  return function AgentChatView({ open, sessionId: id, ...props }: AgentChatViewProps) {
    const { runtime, t } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    const sessionId = id?.trim() ? SessionId(id) : undefined
    const session = useChatSession(runtime, sessionId, open)
    if (!open && !props.renderClosed) return null
    return <AgentChatViewInternal open={open} {...props} runtime={runtime} t={t} sessionId={sessionId} {...session} />
  }
}

function AgentChatViewInternal(props: AgentChatViewInternalProps & { open: boolean }) {
  const { onOutsidePointerDown, title, icon, draggable, className, actions, alert, runtime, t, sessionId, result, retry } = props
  const { open, renderClosed } = props
  const { layout, containerRef, onTitleDoubleClick, panelStyle, resizeHandles, gripProps } = usePanelLayout(
    open ? props : { ...props, draggable: false, resizable: false },
  )
  const titleId = useId()

  useEffect(function listenForOutsidePresses() {
    if (!open || !onOutsidePointerDown) return

    const outside = (event: PointerEvent) => {
      if (!panelPresses.has(event)) onOutsidePointerDown(event)
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
    }
  }, [open, onOutsidePointerDown])

  return (
    <div ref={containerRef} className={css.area}>
      <section
        hidden={!open}
        aria-labelledby={titleId}
        className={clsx(css.panel, className)}
        style={panelStyle}
        onPointerDownCapture={(event) => { panelPresses.add(event.nativeEvent) }}
      >
        <header className={css.header}>
          <PanelHeading
            draggable={draggable}
            moveLabel={t('move')}
            gripProps={gripProps}
            onDoubleClick={onTitleDoubleClick}
          >
            {icon}
            <h2 id={titleId} className={css.title}>
              {title}
            </h2>
          </PanelHeading>

          {!!actions?.length && (
            <div className={css.actions}>
              {actions.map(action => <HeaderAction key={action.id} {...action} />)}
            </div>
          )}
        </header>

        {alert && <div role="alert">{alert}</div>}
        <SessionContent runtime={runtime} t={t} sessionId={sessionId} result={result} retry={retry} />

        {/* Resize grips overlay the panel edges and corners. */}
        {resizeHandles.map(handle => (
          <Grip key={handle} handle={handle} label={t(handle)} {...gripProps} />
        ))}
      </section>
      {!open && renderClosed?.(layout)}
    </div>
  )
}

type PanelHeadingProps = PropsWithChildren<{
  draggable: AgentChatViewInternalProps['draggable']
  moveLabel: string
  onDoubleClick: () => void
  gripProps: ReturnType<typeof usePanelLayout>['gripProps']
}>

function PanelHeading({ draggable, moveLabel, gripProps, onDoubleClick, children }: PanelHeadingProps) {
  if (!draggable) return <div className={css.heading} onDoubleClick={onDoubleClick}>{children}</div>

  return (
    <Grip handle="move" label={moveLabel} onDoubleClick={onDoubleClick} {...gripProps}>
      {children}
    </Grip>
  )
}

function HeaderAction({ label, onClick, icon: Icon }: AgentChatAction) {
  return (
    <Tooltip label={label} portal>
      <Button size="sm" aria-label={label} disabled={!onClick} onClick={onClick}>
        <Icon size={16} />
      </Button>
    </Tooltip>
  )
}
