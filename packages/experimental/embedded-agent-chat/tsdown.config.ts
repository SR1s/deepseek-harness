import type { UserConfig } from 'tsdown'
import { clientBundle, clientShell } from '../../client/tsdown.client.ts'

const plugin = clientBundle(import.meta.dirname, ['lib/types/index.js'])
const react = clientShell(import.meta.dirname, ['lib/types/client/react.js'])

// The React library is consumed by a bundler. Only the Cordis entry uses the DSH module table.
export default (input: Parameters<typeof plugin>[0]): UserConfig[] => {
  const configs = plugin(input)
  if (input.env?.DSH_BUILD_FACE === 'host') return configs
  return [...configs, ...react(input)]
}
