/** Each sidebar plugin page owns its floating view and open state. */
import { useCallback, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { Button, IconQueueOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { HostObservable, InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './PluginsChat.module.css'

// The floating view clamps the requested origin to the last position that fits its parent.
const bottomRight = { x: Number.MAX_SAFE_INTEGER, y: Number.MAX_SAFE_INTEGER }
const minSize = { width: 320, height: 320 }

type PluginsChatProps = Pick<PropsRuntime<'shell.overlay'>, 'useSessions'>
  & Pick<Context['embeddedAgentChat'], 'FloatingAgentChatView'>
  & InjectFace<{
    hooks: {
      title: HostObservable<string>
      sidebarPage: HostObservable<MainPanelId | null>
    }
  }>

/**
 * Match the selected main panel to a sidebar registration, even when the sidebar is collapsed.
 * @param props - Shell selectors, localized title and public floating component.
 * @returns A fresh launcher for each sidebar page, or nothing outside those pages.
 */
export function PluginsChat({ useSidebarPage, ...chat }: PluginsChatProps) {
  const panelId = useSidebarPage(id => id)
  if (panelId === null) return null
  return <PluginsChatView key={panelId} {...chat} />
}

function PluginsChatView({ useSessions, useTitle, FloatingAgentChatView }: Omit<PluginsChatProps, 'useSidebarPage'>) {
  const [open, setOpen] = useState(false)
  const openChat = useCallback(() => { setOpen(true) }, [])
  const title = useTitle(text => text)
  const sessionId = useSessions(list =>
    Object.values(list.byId).find(row => (row.retainedBy.mainView ?? 0) > 0)?.id)

  return (
    <div className={css.container} data-open={open}>
      {!open && (
        <Button
          variant="primary"
          className={css.entry}
          icon={<IconQueueOutlineRegular size={16} />}
          onClick={openChat}
        >
          {title}
        </Button>
      )}
      <FloatingAgentChatView
        open={open}
        onOpenChange={setOpen}
        sessionId={sessionId ?? null}
        title={title}
        initialPosition={bottomRight}
        minSize={minSize}
        sizePresets
        draggable
        resizable
      />
    </div>
  )
}
