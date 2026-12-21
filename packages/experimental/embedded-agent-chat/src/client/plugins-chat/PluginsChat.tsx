/** Only the active Plugins page owns an open state and a floating view. */
import { useCallback, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { Button, IconQueueOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './PluginsChat.module.css'

type ChatProps = Pick<PropsRuntime<'shell.overlay'>, 'useSessions'>
  & Pick<Context['embeddedAgentChat'], 'FloatingAgentChatView'>
  & InjectFace<{ hooks: { title: HostObservable<string> } }>

/**
 * Unmount the view on departure so the next visit starts with the launcher.
 * @param props - Shell selectors, localized title and public floating component.
 * @returns The Plugins page overlay while its main panel is selected.
 */
export function PluginsChat({
  usePanelInfo, useSessions, useTitle, FloatingAgentChatView,
}: ChatProps & Pick<PropsRuntime<'shell.overlay'>, 'usePanelInfo'>) {
  const active = usePanelInfo(info => info.activePanelId === 'plugins')
  if (!active) return null
  return <PluginsChatView useSessions={useSessions} useTitle={useTitle} FloatingAgentChatView={FloatingAgentChatView} />
}

function PluginsChatView({ useSessions, useTitle, FloatingAgentChatView }: ChatProps) {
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
      <FloatingAgentChatView open={open} onOpenChange={setOpen} sessionId={sessionId ?? null} title={title} />
    </div>
  )
}
