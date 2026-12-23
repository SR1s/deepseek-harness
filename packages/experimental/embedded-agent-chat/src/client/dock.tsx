/** The Dock owns presentation. The same floating view owns geometry and Session retention throughout. */
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { Button, IconPlusOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { FloatingAgentChatViewProps, floatingAgentChatViewFor } from './floating.tsx'
import type { ChatText } from './locales.ts'
import type { AgentChatLayout } from './panel/props.ts'
import css from './dock.module.css'

type Mode = 'minimized' | 'compact' | 'expanded'

/** Place in a positioned workspace. Supply a unique persistenceKey to restore the expanded rectangle. */
export type CodexAgentChatViewDockProps = Pick<FloatingAgentChatViewProps,
  'sessionId' | 'title' | 'icon' | 'persistenceKey' | 'initialSize' | 'initialPosition' | 'minSize' | 'maxSize'>

const bottomRight = { x: Number.MAX_SAFE_INTEGER, y: Number.MAX_SAFE_INTEGER }
const minSize = { width: 320, height: 320 }

function Minus({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden><path d="M3 8h10" stroke="currentColor" strokeLinecap="round" /></svg>
}

interface EntryProps extends AgentChatLayout {
  compact: boolean
  title: string
  t: ChatText
  change: (mode: Mode) => void
}

function Entry({ compact, title, t, change, displayRect, containerSize }: EntryProps) {
  const showCompact = useCallback(() => { change('compact') }, [change])
  const minimize = useCallback(() => { change('minimized') }, [change])
  const expand = useCallback(() => { change('expanded') }, [change])
  const { x, y, width, height } = displayRect
  const style = { right: containerSize.width - x - width, bottom: containerSize.height - y - height, maxWidth: width, maxHeight: height }
  if (!compact) return (
    <Button className={css.launcher} style={style} aria-label={title} onClick={showCompact}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
        <path d="M4 14.6a7.5 7.5 0 1 1 3 2.3L3 17.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </Button>
  )
  return (
    <div className={css.compact} style={{ ...style, width }}>
      <div className={css.bar}>
        <strong>{title}</strong>
        <Button size="sm" aria-label={t('minimize')} onClick={minimize}><Minus size={16} /></Button>
      </div>
      <Button className={css.prompt} onClick={expand} icon={<IconPlusOutlineRegular size={16} />}>
        {t('prompt')}
      </Button>
    </div>
  )
}

/**
 * Bind the three presentations to one installation.
 * @param FloatingAgentChatView - Bound window with navigation, gestures and presets.
 * @param store - Installation translations.
 * @returns A self-contained workspace Dock.
 */
export function codexAgentChatViewDockFor(
  FloatingAgentChatView: ReturnType<typeof floatingAgentChatViewFor>,
  store: ObservableSnapshot<{ t: ChatText }>,
) {
  const subscribe = store.subscribe.bind(store)
  const getSnapshot = store.getSnapshot.bind(store)
  return function CodexAgentChatViewDock(props: CodexAgentChatViewDockProps) {
    const { t } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    const [mode, setMode] = useState<Mode>('minimized')
    const root = useRef<HTMLDivElement>(null)
    const open = mode === 'expanded'

    // First expansion may precede Session readiness. Stop watching as soon as the editor is focusable.
    useLayoutEffect(() => {
      const area = root.current
      if (!open || !area) return
      const observer = new MutationObserver(focus)
      function focus() {
        const input = area?.querySelector<HTMLElement>('[data-composer-input][contenteditable="true"]')
        if (!input) return
        observer.disconnect()
        input.focus({ preventScroll: true })
      }
      observer.observe(area, { childList: true, subtree: true, attributeFilter: ['contenteditable'] })
      focus()
      return () => { observer.disconnect() }
    }, [open])

    const onOpenChange = useCallback<FloatingAgentChatViewProps['onOpenChange']>((_, reason) => {
      setMode(reason === 'outside-pointer' ? 'compact' : 'minimized')
    }, [])
    const renderClosed = useCallback((layout: AgentChatLayout) => (
      <Entry {...layout} compact={mode === 'compact'} title={props.title} t={t} change={setMode} />
    ), [mode, props.title, t])

    return (
      <div ref={root} className={css.dock}>
        <FloatingAgentChatView
          initialPosition={bottomRight}
          minSize={minSize}
          {...props}
          draggable
          resizable
          sizePresets
          className={css.window ?? ''}
          open={open}
          collapseButton={{ label: t('minimize'), icon: Minus }}
          onOpenChange={onOpenChange}
          renderClosed={renderClosed}
        />
      </div>
    )
  }
}
