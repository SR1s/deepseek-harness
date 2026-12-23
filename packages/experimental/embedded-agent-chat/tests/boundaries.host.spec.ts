/** Enforce the plugin's import direction, including type-only imports and re-exports. */
import { globSync, readFileSync } from 'node:fs'
import { posix, sep } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'

function allowed(source: string, target: string): boolean {
  // Only the two DSH discovery files can forward to the actual entries.
  if (source === 'index.ts') return target === 'host.ts'
  if (source === 'client/index.ts') {
    return target === 'client.tsx' || target === 'client/dock.tsx' || target === 'client/floating.tsx' || target === 'client/panel/props.ts'
  }
  if (target === 'client/index.ts') return false
  const business = 'client/plugins-chat/'
  if (source.startsWith(business)) return target.startsWith(business)
  if (target.startsWith(business)) return source === 'client.tsx' && target === business + 'index.ts'
  if (target.startsWith('shared/')) return true
  const side = source.split(/[/.]/u, 1)[0]
  return (side === 'client' || side === 'host') && target.startsWith(`${side}/`)
}

it('isolates Host, Client and PluginsChat and composes them only at their entries', () => {
  const src = new URL('../src/', import.meta.url)
  const violations: string[] = []
  const files = globSync('**/*.{ts,tsx}', { cwd: src })
  expect(files).toEqual(expect.arrayContaining(['host.ts', 'client.tsx']))
  for (const path of files) {
    const file = path.split(sep).join('/')
    const source = readFileSync(new URL(file, src), 'utf8')
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      if (fileName.startsWith('.')) {
        if (allowed(file, posix.join(posix.dirname(file), fileName))) continue
      } else if (!/^@deepseek-ai\/dsh-embedded-agent-chat(?:\/|$)/u.test(fileName)) continue
      violations.push(`${file} → ${fileName}`)
    }
  }
  expect(violations).toEqual([])
})
