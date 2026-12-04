/** Run the public API against the released DSH Web client and its official renderer. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = createRequire(new URL('../../../../apps/web/package.json', import.meta.url))('playwright')
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild')
const dsh = resolve(process.argv[2] ?? './node_modules/.bin/dsh')
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
const directory = await mkdtemp(join(tmpdir(), 'dsh-embedded-agent-chat-'))
const profile = join(directory, 'home')
let processHost
let browser

async function plugin(name, entry) {
  const root = join(directory, name)
  const output = join(root, 'lib')
  await mkdir(output, { recursive: true })
  const result = await build({
    entryPoints: [new URL(entry, import.meta.url).pathname],
    outfile: join(output, 'client.js'),
    bundle: true,
    write: false,
    jsx: 'automatic',
    format: 'cjs',
    platform: 'browser',
    external: ['react', 'react-dom', '@deepseek-ai/cordis'],
    loader: { '.module.css': 'local-css' },
  })
  const code = result.outputFiles.find(file => file.path.endsWith('.js')).text
  const css = result.outputFiles.find(file => file.path.endsWith('.css'))?.text ?? ''
  await writeFile(join(root, 'package.json'), JSON.stringify({
    name, version: '0.0.0', type: 'module',
    exports: { '.': './lib/index.js', './client': './lib/client.js', './package.json': './package.json' },
    dsh: { client: { platform: 'web' } },
  }))
  await writeFile(join(output, 'index.js'), 'export function apply() {}\n')
  await writeFile(join(output, 'client.js'), `window.__ModuleLoader__.load({
    id: ${JSON.stringify(name)},
    factory(require) {
      var module = { exports: {} };
      const style = document.createElement('style');
      style.textContent = ${JSON.stringify(css)};
      document.head.append(style);
      ${code}
      return module.exports;
    }
  });\n`)
  const installed = join(profile, 'profiles', 'web', 'node_modules')
  await mkdir(installed, { recursive: true })
  await symlink(root, join(installed, name), 'dir')
}

function startup(child) {
  return new Promise((resolveStart, rejectStart) => {
    let data = ''
    const timer = setTimeout(() => finish(new Error('DSH did not announce Web readiness')), 30_000)
    const ended = code => finish(new Error(`DSH stopped before Web readiness (exit ${code}): ${data}`))
    const finish = (error, url) => {
      clearTimeout(timer)
      child.off('exit', ended)
      child.off('error', finish)
      child.stdout.off('data', read)
      child.stderr.off('data', read)
      if (error === undefined) resolveStart(url)
      else rejectStart(error)
    }
    const read = chunk => {
      data = (data + chunk).slice(-16_384)
      const match = data.match(/^dsh web: (https?:\/\/[^\s]+)\s/m)
      if (match !== null) finish(undefined, match[1])
    }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
    child.on('exit', ended)
    child.on('error', finish)
  })
}

try {
  const version = spawn(dsh, ['--version'])
  let output = ''
  version.stdout.on('data', chunk => { output += chunk })
  assert.deepEqual(await once(version, 'exit'), [0, null])
  assert.equal(output.trim(), '0.2.2-rc.5')
  await plugin('embedded-agent-chat', '../src/client/index.ts')
  await plugin('embedded-agent-chat-consumer', './fixture/fixture.client.tsx')
  const patch = join(directory, 'smoke.overlay.yml')
  await writeFile(patch, `- id: ui-settings-models
  config:
    credentialOnboarding: false
- insert:
    - id: embedded-agent-chat
      name: embedded-agent-chat
    - id: embedded-agent-chat-consumer
      name: embedded-agent-chat-consumer
`)
  processHost = spawn(dsh, ['web', '--patch', patch, '--no-open', '--port', '0'], {
    cwd: directory,
    env: { ...process.env, DSH_HOME: profile },
  })
  const url = await startup(processHost)
  browser = await chromium.launch({ executablePath: chromiumPath, headless: true })
  const page = await browser.newPage({ viewport: { width: 1350, height: 900 } })
  page.setDefaultTimeout(10_000)
  const errors = []
  page.on('pageerror', error => { errors.push(error.message) })
  await page.goto(url)
  const fixture = page.locator('[data-embedded-chat-fixture]')
  const notice = page.getByRole('dialog', { name: 'Preview Notice' })
  await notice.getByRole('button', { name: 'Continue' }).click({ timeout: 15_000 })
  const window = fixture.locator('[data-agent-chat-window]')
  const dock = fixture.locator('[data-agent-chat-dock]')
  const editor = '[data-composer-input][contenteditable="true"]'
  const windowEditor = window.locator(editor)
  const dockEditor = dock.locator(editor)
  assert.equal(await window.count(), 0)
  await fixture.getByRole('button', { name: 'Open window' }).click()
  await window.getByText('Select a conversation').waitFor()
  await fixture.getByRole('button', { name: 'Select test session' }).click()
  await windowEditor.fill('draft shared only through DSH')
  await fixture.getByRole('button', { name: 'Send invalid' }).click()
  await fixture.getByText('invalid-message', { exact: false }).waitFor()
  await dock.getByText('This conversation is open elsewhere').waitFor()
  assert.equal(await fixture.locator(editor).count(), 1)
  await window.getByRole('button', { name: 'Hide conversation' }).click()
  await dockEditor.waitFor()
  assert.equal(await dockEditor.innerText(), 'draft shared only through DSH')
  assert.ok((await dock.getByRole('region').boundingBox()).height > 250)
  await dock.getByRole('button', { name: 'Hide conversation' }).click()
  await dockEditor.waitFor({ state: 'detached' })
  await fixture.getByRole('button', { name: 'Open window' }).click()
  assert.equal(await windowEditor.innerText(), 'draft shared only through DSH')
  const before = await window.boundingBox()
  await window.locator('[data-edge="e"]').press('ArrowLeft')
  assert.ok((await window.boundingBox()).width < before.width)
  for (const [width, colorScheme] of [[390, 'dark'], [900, 'light']]) {
    await page.setViewportSize({ width, height: 760 })
    await page.emulateMedia({ colorScheme })
    await page.waitForFunction(() => {
      const bounds = document.querySelector('[data-agent-chat-window]')?.getBoundingClientRect()
      return bounds !== undefined && bounds.left >= 0 && bounds.right <= innerWidth + 0.5
    })
    assert.equal(await windowEditor.isVisible(), true)
  }
  assert.deepEqual(errors, [])
  console.log('DSH 0.2.2-rc.5 Embedded Agent Chat smoke passed')
} finally {
  await browser?.close()
  if (processHost?.pid !== undefined && processHost.exitCode === null && processHost.signalCode === null) {
    const exited = once(processHost, 'exit')
    const terminate = setTimeout(() => { processHost.kill('SIGKILL') }, 5_000)
    terminate.unref()
    processHost.kill('SIGTERM')
    await exited
    clearTimeout(terminate)
  }
  await rm(directory, { recursive: true, force: true })
}
