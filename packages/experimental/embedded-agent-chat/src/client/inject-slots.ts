/** Compose DSH slot subscriptions so each declaration owns the next subscription. */
import type { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'

type SlotKey = Parameters<SlotRegistry['inject']>[0]
type SlotKeys = readonly [SlotKey, ...SlotKey[]]
type SlotSetup = Parameters<SlotRegistry['inject']>[1]

/**
 * Keep a contribution active while all required slots are declared.
 * @param slots - Registry bound to the calling plugin's scope.
 * @param keys - One or more required slot names, in subscription order.
 * @param setup - Install the contribution each time all declarations become available.
 * @returns A disposer for the subscriptions and any active contribution.
 */
export function injectSlots(slots: SlotRegistry, keys: SlotKeys, setup: SlotSetup): ReturnType<SlotRegistry['inject']> {
  const [first, second, ...rest] = keys
  if (second === undefined) return slots.inject(first, setup)

  return slots.inject(first, () => injectSlots(slots, [second, ...rest], setup))
}
