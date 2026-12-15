/** Controlled workspace panel. Its layout survives editor and Session changes. */
import { useCallback, useEffect, useId, useState, useSyncExternalStore, type ComponentProps, type PropsWithChildren } from 'react'
import clsx from 'clsx'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import {
  Button,
  IconChevronDownOutlineRegular,
  IconFullscreenOutlineRegular,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { SessionContent } from '../conversation/SessionContent.tsx'
import type { AgentChatDependencies } from '../runtime.ts'
import { useChatSession } from '../conversation/session.ts'
import { Grip, useFloatingLayout } from './floating-layout.tsx'
import type { AgentChatViewProps } from './props.ts'
import css from './panel.module.css'

/**
 * Bind the view once per installation so service changes preserve each panel's layout.
 * @param store - Publishes runtime replacements and translation changes for this installation.
 * @returns The controlled view exposed to workspace plugins.
 */
export function agentChatViewFor(store: ObservableSnapshot<AgentChatDependencies>) {
  const subscribe = store.subscribe.bind(store)
  const getSnapshot = store.getSnapshot.bind(store)

  return function AgentChatView(props: AgentChatViewProps) {
    const { runtime, t } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    return <ChatPanel {...props} runtime={runtime} t={t} />
  }
}

// React capture follows portals. A press in any panel belongs to that panel,
// so sibling panels ignore it too. No DOM nodes or panel instances are retained.
const panelPresses = new WeakSet<PointerEvent>()

function ChatPanel(props: AgentChatViewProps & AgentChatDependencies) {
  const { open, onOpenChange, title, icon, draggable, className, runtime, t } = props
  const { containerRef, panelStyle, resizeHandles, gripProps, cycleSize } = useFloatingLayout(props)

  // DSH matches IDs exactly. Only blank input clears the selection.
  const sessionId = props.sessionId?.trim() ? SessionId(props.sessionId) : undefined
  const { result, retry } = useChatSession(runtime, sessionId, open)
  const [failedNavigationId, setFailedNavigationId] = useState<SessionId>()
  const titleId = useId()

  const collapse = useCallback(function collapseFromTitleBar() {
    onOpenChange(false, 'collapse-button')
  }, [onOpenChange])

  useEffect(function listenForOutsidePresses() {
    if (!open) return

    function dismissOutside(event: PointerEvent) {
      if (!panelPresses.has(event)) onOpenChange(false, 'outside-pointer')
    }

    document.addEventListener('pointerdown', dismissOutside)
    return function removeOutsideListener() {
      document.removeEventListener('pointerdown', dismissOutside)
    }
  }, [open, onOpenChange])

  const navigate = useCallback(() => {
    if (!runtime || !sessionId) return
    try {
      runtime.uiWorkspace.openSession(sessionId)
      setFailedNavigationId(undefined)
    } catch {
      setFailedNavigationId(sessionId)
    }
  }, [runtime, sessionId])

  if (!open) return null

  const openFullSession = runtime && sessionId ? navigate : undefined
  const showNavigationError = sessionId !== undefined && failedNavigationId === sessionId

  return (
    <div ref={containerRef} className={css.area}>
      <section
        aria-labelledby={titleId}
        className={clsx(css.panel, className)}
        style={panelStyle}
        onPointerDownCapture={(event) => { panelPresses.add(event.nativeEvent) }}
      >
        <header className={css.header}>
          <PanelHeading cycleSize={cycleSize} draggable={draggable} moveLabel={t('move')} gripProps={gripProps}>
            {icon}
            <h2 id={titleId} className={css.title}>
              {title}
            </h2>
          </PanelHeading>

          <div className={css.actions}>
            <HeaderAction label={t('open')} disabled={!openFullSession} onClick={openFullSession}>
              <IconFullscreenOutlineRegular size={16} />
            </HeaderAction>
            <HeaderAction label={t('collapse')} onClick={collapse}>
              <IconChevronDownOutlineRegular size={16} />
            </HeaderAction>
          </div>
        </header>

        {showNavigationError && <div role="alert">{t('navigation')}</div>}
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
  cycleSize: (() => void) | undefined
  moveLabel: string
  gripProps: ReturnType<typeof useFloatingLayout>['gripProps']
}>

function PanelHeading({ cycleSize, draggable, moveLabel, gripProps, children }: PanelHeadingProps) {
  if (!draggable) return <div className={css.heading} onDoubleClick={cycleSize}>{children}</div>

  return (
    <Grip handle="move" onDoubleClick={cycleSize} label={moveLabel} {...gripProps}>
      {children}
    </Grip>
  )
}

type HeaderActionProps = Pick<ComponentProps<typeof Button>, 'children' | 'disabled' | 'onClick'> & { label: string }

function HeaderAction({ label, disabled, onClick, children }: HeaderActionProps) {
  return (
    <Tooltip label={label} portal>
      <Button size="sm" aria-label={label} disabled={disabled} onClick={onClick}>
        {children}
      </Button>
    </Tooltip>
  )
}
