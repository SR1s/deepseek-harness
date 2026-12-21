/** Session retention outlives the visible panel and its gesture state. */
import { useEffect, useId, type PropsWithChildren } from 'react'
import clsx from 'clsx'
import { Button, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { SessionContent } from '../conversation/SessionContent.tsx'
import type { AgentChatDependencies } from '../runtime.ts'
import { useChatSession } from '../conversation/session.ts'
import { Grip, useFloatingLayout } from './floating-layout.tsx'
import type { AgentChatAction, AgentChatViewProps } from './props.ts'
import css from './panel.module.css'

// React capture follows portals. A press in any panel belongs to that panel,
// so sibling panels ignore it too. No DOM nodes or panel instances are retained.
const panelPresses = new WeakSet<PointerEvent>()

type PanelProps = Omit<AgentChatViewProps, 'sessionId'> & AgentChatDependencies & { sessionId: SessionId | undefined }

/**
 * Retain the selected Session independently of panel visibility.
 * @param props - Controlled view inputs and the installation's current dependencies.
 * @returns The visible panel or null while collapsed.
 */
export function ChatPanel(props: PanelProps) {
  const session = useChatSession(props.runtime, props.sessionId, props.open)
  if (!props.open) return null
  return <VisiblePanel {...props} {...session} />
}

function VisiblePanel(props: PanelProps & ReturnType<typeof useChatSession>) {
  const { onOutsidePointerDown, title, icon, draggable, className, actions, alert, runtime, t, sessionId, result, retry } = props
  const { containerRef, panelStyle, resizeHandles, gripProps } = useFloatingLayout(props)
  const titleId = useId()

  useEffect(function listenForOutsidePresses() {
    if (!onOutsidePointerDown) return

    const outside = (event: PointerEvent) => {
      if (!panelPresses.has(event)) onOutsidePointerDown(event)
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
    }
  }, [onOutsidePointerDown])

  return (
    <div ref={containerRef} className={css.area}>
      <section
        aria-labelledby={titleId}
        className={clsx(css.panel, className)}
        style={panelStyle}
        onPointerDownCapture={(event) => { panelPresses.add(event.nativeEvent) }}
      >
        <header className={css.header}>
          <PanelHeading draggable={draggable} moveLabel={t('move')} gripProps={gripProps}>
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
    </div>
  )
}

type PanelHeadingProps = PropsWithChildren<{
  draggable: AgentChatViewProps['draggable']
  moveLabel: string
  gripProps: ReturnType<typeof useFloatingLayout>['gripProps']
}>

function PanelHeading({ draggable, moveLabel, gripProps, children }: PanelHeadingProps) {
  if (!draggable) return <div className={css.heading}>{children}</div>

  return (
    <Grip handle="move" label={moveLabel} {...gripProps}>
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
