/** DeepSeek Harness Client plugin entry for Embedded Agent Chat. */
import type { Context } from '@deepseek-ai/cordis'
import { install } from './runtime/install.ts'

/**
 * Install the Embedded Agent Chat Runtime in the Client plugin scope.
 * @param ctx - Client Cordis context.
 */
export function apply(ctx: Context): void {
  install(ctx)
}
