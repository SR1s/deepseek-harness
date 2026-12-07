import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const require = createRequire(import.meta.url)
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild')
const { chromium } = createRequire(new URL('../../../../apps/web/package.json', import.meta.url))('playwright')
const binary = resolve(process.argv[2] ?? 'node_modules/.bin/dsh')
const { stdout } = await promisify(execFile)(binary, ['--version'])
assert.equal(stdout.trim(), '0.2.2-rc.5')

const directory = await mkdtemp(join(tmpdir(), 'embedded-chat-rc5-'))
let host
let browser

async function installBuiltRuntime() {
  const packageName = '@deepseek-ai/dsh-embedded-agent-chat'
  const plugin = join(directory, 'profiles', 'web', 'node_modules', packageName)
  await mkdir(join(plugin, 'lib'), { recursive: true })
  for (const file of ['package.json', 'lib/index.js', 'lib/client.js']) {
    await copyFile(new URL(`../${file}`, import.meta.url), join(plugin, file))
  }
}

async function addFixture(name, entry) {
  const plugin = join(directory, 'profiles', 'web', 'node_modules', name)
  const lib = join(plugin, 'lib')
  await mkdir(lib, { recursive: true })
  const result = await build({
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
    outfile: join(lib, 'client.js'),
    bundle: true,
    platform: 'browser',
    format: 'cjs',
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    banner: { js: "var React = require('react');" },
    external: ['react', 'react-dom'],
    loader: { '.module.css': 'local-css' },
    write: false,
  })
  const code = result.outputFiles.find(file => file.path.endsWith('.js')).text
  const css = result.outputFiles.find(file => file.path.endsWith('.css'))?.text ?? ''
  await writeFile(join(lib, 'client.js'), `window.__ModuleLoader__.load({id: ${JSON.stringify(name)}, factory(require) {
    const module = { exports: {} };
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(css)};
    document.head.append(style);
    ${code}
    return module.exports;
  }});`)
  await writeFile(join(lib, 'index.js'), 'export function apply() {}')
  await writeFile(join(plugin, 'package.json'), JSON.stringify({
    name, version: '0.0.0', type: 'module',
    exports: { '.': './lib/index.js', './client': './lib/client.js', './package.json': './package.json' },
    dsh: { client: { platform: 'web' } },
  }))
}

async function hostUrl(child) {
  const lines = createInterface({ input: child.stdout })
  const errors = []
  child.stderr.on('data', data => errors.push(String(data)))
  const timeout = AbortSignal.timeout(45_000)
  try {
    for (;;) {
      const [line] = await once(lines, 'line', { signal: timeout })
      const match = /^dsh web: (https?:\/\/\S+)/u.exec(line)
      if (match !== null) return match[1]
    }
  } catch (error) {
    throw new Error(errors.join(''), { cause: error })
  } finally {
    lines.close()
    child.stdout.resume()
  }
}

try {
  await installBuiltRuntime()
  await addFixture('embedded-chat-panel-fixture', './fixtures/consumer.tsx')
  const patch = join(directory, 'smoke.patch.yml')
  await writeFile(patch, `- id: ui-settings-models
  config:
    credentialOnboarding: false
- insert:
    - id: embedded-agent-chat
      name: '@deepseek-ai/dsh-embedded-agent-chat'
    - id: embedded-chat-panel-fixture
      name: embedded-chat-panel-fixture
`)
  host = spawn(binary, ['web', '--patch', patch, '--no-open', '--port', '0'], {
    cwd: directory, env: { ...process.env, DSH_HOME: directory },
  })
  const url = await hostUrl(host)
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const page = await browser.newPage({ viewport: { width: 1250, height: 850 } })
  page.setDefaultTimeout(12_000)
  const errors = []
  page.on('pageerror', error => { errors.push(error.message) })
  await page.goto(url)
  const notice = page.getByRole('dialog', { name: 'Preview Notice' })
  await Promise.race([
    notice.getByRole('button', { name: 'Continue' }).click(),
    page.getByRole('button', { name: 'Open Embedded Window' }).waitFor({ state: 'visible' })
      .then(async () => { if (await notice.isVisible()) await notice.getByRole('button', { name: 'Continue' }).click() }),
  ])

  const window = page.getByRole('region', { name: 'Embedded Window' })
  const dock = page.getByRole('region', { name: 'Embedded Dock' })
  const editor = '[data-composer-input][contenteditable="true"]'
  await page.getByRole('button', { name: 'Open Embedded Window' }).click()
  await window.getByText('Select a session').waitFor()
  await page.getByRole('button', { name: 'Select Test Session' }).click()
  await window.locator(editor).fill('DSH owns this draft')
  await page.getByRole('button', { name: 'Embedded Dock' }).click()
  await dock.getByText('This session is already open in another conversation').waitFor()
  assert.equal(await page.locator(editor).count(), 1)
  await window.getByRole('button', { name: 'Hide conversation' }).click()
  await dock.locator(editor).waitFor()
  assert.equal(await dock.locator(editor).innerText(), 'DSH owns this draft')
  await dock.getByRole('button', { name: 'Hide conversation' }).click()
  await page.locator(editor).waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Open Embedded Window' }).click()
  assert.equal(await window.locator(editor).innerText(), 'DSH owns this draft')
  const before = await window.boundingBox()
  await window.getByRole('button', { name: 'Move conversation' }).press('ArrowRight')
  const moved = await window.boundingBox()
  assert.ok(before !== null && moved !== null && moved.x > before.x)
  await window.locator('[data-edge="se"]').press('ArrowRight')
  const resized = await window.boundingBox()
  assert.ok(resized !== null && resized.width > moved.width)
  await page.setViewportSize({ width: 390, height: 740 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(() => {
    const panel = document.querySelector('[aria-label="Embedded Window"]')?.getBoundingClientRect()
    return panel !== undefined && panel.left >= 0 && panel.right <= innerWidth + 1
  })
  await page.setViewportSize({ width: 1250, height: 850 })
  await window.getByRole('button', { name: 'Open full conversation' }).click()
  await window.waitFor({ state: 'detached' })
  const mainChat = page.locator('[data-conversation-content]')
  await mainChat.waitFor()
  assert.deepEqual(errors, [])
  console.log('DSH 0.2.2-rc.5 official Conversation smoke passed')
} finally {
  await browser?.close()
  if (host !== undefined && host.exitCode === null && host.signalCode === null) {
    const exited = once(host, 'exit')
    host.kill('SIGTERM')
    await exited
  }
  await rm(directory, { recursive: true, force: true })
}
