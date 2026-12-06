import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(import.meta.dirname, ['lib/types/index.js', 'lib/types/client/react.js'], {
  lib: {
    entry: { index: 'lib/types/index.js', 'client.node': 'lib/types/client/react.js' },
    deps: {
      neverBundle: /^(?:react(?:-dom)?|@deepseek-ai\/(?:cordis|dsh-client-store))(?:\/|$)/,
    },
    plugins: [
      {
        name: 'embedded-agent-chat-stylesheet',
        resolveId(source) {
          if (source === './chat.module.css') return { id: '../src/client/chat.module.css', external: true }
        },
      },
    ],
  },
})
