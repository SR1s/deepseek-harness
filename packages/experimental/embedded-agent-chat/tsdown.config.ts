import { clientBundle, clientShell } from '../../client/tsdown.client.ts'

const plugin = clientBundle(import.meta.dirname, ['lib/types/index.js'])
const react = clientShell(import.meta.dirname, ['lib/types/client/react.js'])

/** Emit the DSH module-loader entry and the ESM entry used by React consumers. */
export default (input: Parameters<typeof plugin>[0]) => input.env?.DSH_BUILD_FACE === 'host'
  ? plugin(input)
  : [...plugin(input), ...react(input)]
