/** The launcher and heading share a translation even before the renderer has a locale. */
import type { Context } from '@deepseek-ai/cordis'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'

const label = { en: 'Session', zh: '会话' }

/**
 * A slot with a required locale namespace cannot render before the locale service loads.
 * @param ctx - Consumer scope whose optional locale can change while the panel stays mounted.
 * @returns A title source that follows the host language and falls back to Chinese.
 */
export function pluginsChatTitle(ctx: Context): HostObservable<string> {
  return {
    getSnapshot: () => ctx.get('locale')?.resolveText(label) ?? label.zh,
    subscribe(notify) {
      const binding = ctx.inject(['locale'], (scope) => {
        scope.effect(() => scope.locale.subscribe(notify))
        scope.effect(() => notify, 'Plugins chat: restore the fallback title on locale removal')
        notify()
      })
      return () => { void binding.dispose() }
    },
  }
}
