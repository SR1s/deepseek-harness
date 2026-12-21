/** Keep the shared renderer connected across pages and scope the built-in chat to Plugins. */
import { useCallback, useLayoutEffect, useState, type ComponentType } from 'react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { collapseBehavior } from './behaviors/actions.ts'
import type { ConversationRenderer } from './conversation/Conversation.tsx'
import type { AgentChatViewProps } from './panel/props.ts'
import type { AgentChatDependencies } from './runtime.ts'
import css from './overlay.module.css'

type PluginsChatProps = Pick<PropsRuntime<'shell.overlay'>, 'useSessions'> & {
  AgentChatView: ComponentType<AgentChatViewProps>
  useChat: SnapshotSelectorHook<AgentChatDependencies>
}

type BridgeProps = ConversationRenderer & PluginsChatProps & Pick<PropsRuntime<'shell.overlay'>, 'usePanelInfo'> & {
  connect: (renderer: ConversationRenderer) => (() => void) | undefined
}

/**
 * Share the shell's authorized renderer with every view in this installation.
 * @param props - Renderer capabilities, selection hooks and the bound view.
 * @returns A fresh, collapsed chat for each visit to Plugins.
 */
export function RendererBridge({ SessionProvider, renderSlot, connect, usePanelInfo, ...chat }: BridgeProps) {
  useLayoutEffect(() => connect({ SessionProvider, renderSlot }), [connect, SessionProvider, renderSlot])
  const inPlugins = usePanelInfo(info => info.activePanelId === 'plugins')
  return inPlugins && <PluginsChat {...chat} />
}

const panelSize = { width: 480, height: 600 }
const panelRect = { x: 0, y: 0, ...panelSize }

function PluginsChat({ AgentChatView, useSessions, useChat }: PluginsChatProps) {
  const [open, setOpen] = useState(false)
  const expand = useCallback(() => setOpen(true), [])
  const { t } = useChat(state => state)
  const sessionId = useSessions(state =>
    Object.values(state.byId).find(session => (session.retainedBy.mainView ?? 0) > 0)?.id,
  )
  const collapse = collapseBehavior(setOpen, t)
  const title = t('session')

  return (
    <div className={css.corner} style={open ? panelSize : undefined}>
      {!open && (
        <Button className={css.launcher} variant="primary" onClick={expand}>
          {title}
        </Button>
      )}
      <AgentChatView
        open={open}
        sessionId={sessionId ?? null}
        title={title}
        rect={panelRect}
        actions={[collapse.action]}
        onOutsidePointerDown={collapse.onOutsidePointerDown}
      />
    </div>
  )
}
