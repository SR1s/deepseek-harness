/** Exercise the built Client plugin with a published DSH Web server. */
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const require = createRequire(import.meta.url)
const { chromium } = createRequire(new URL('../../../../apps/web/package.json', import.meta.url))('playwright')
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild')
assert.ok(process.argv[2], 'Pass the path to an installed dsh 0.2.2-rc.5 CLI')
const cli = resolve(process.argv[2])
const { stdout: version } = await promisify(execFile)(cli, ['--version'])
assert.equal(version.trim(), '0.2.2-rc.5')

const directory = await mkdtemp(join(tmpdir(), 'dsh-chat-release-'))
const home = join(directory, 'home')
const installed = join(home, 'profiles', 'web', 'node_modules')
const plugin = '@deepseek-ai/dsh-embedded-agent-chat'
const fixture = 'dsh-embedded-chat-business'
let host
let browser
let page
const diagnostics = []

async function installFixture() {
  const target = join(installed, fixture)
  await mkdir(target, { recursive: true })
  const artifact = await build({
    entryPoints: [fileURLToPath(new URL('./fixtures/business.tsx', import.meta.url))],
    outfile: join(target, 'client.js'),
    bundle: true, write: false, format: 'cjs', jsx: 'automatic', platform: 'browser',
    external: ['react', 'react-dom', '@deepseek-ai/cordis', '@deepseek-ai/dsh-client-store'],
    loader: { '.module.css': 'local-css' },
  })
  const js = artifact.outputFiles.find(file => file.path.endsWith('.js')).text
  const css = artifact.outputFiles.find(file => file.path.endsWith('.css')).text
  await Promise.all([
    writeFile(join(target, 'package.json'), JSON.stringify({
      name: fixture, version: '0.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web' } },
    })),
    writeFile(join(target, 'index.js'), 'export function apply() {}\n'),
    writeFile(join(target, 'client.js'), `window.__ModuleLoader__.load({
      id: ${JSON.stringify(fixture)},
      factory(require) {
        const module = { exports: {} };
        const style = document.createElement('style');
        style.textContent = ${JSON.stringify(css)};
        document.head.append(style);
        ${js}
        return module.exports;
      }
    });\n`),
  ])
}

function awaitListening(child) {
  return new Promise((resolveReady, reject) => {
    let output = ''
    const timer = setTimeout(() => finish(new Error(`Web startup timed out:\n${output}`)), 60_000)
    function onExit(code) { finish(new Error(`Web exited with ${code}:\n${output}`)) }
    function onData(chunk) {
      output = (output + chunk).slice(-20_000)
      const match = /^dsh web: (https?:\/\/[^\s]+)\s/m.exec(output)
      if (match) finish(undefined, match[1])
    }
    function finish(error, url) {
      clearTimeout(timer)
      child.off('exit', onExit)
      child.off('error', finish)
      child.stdout.off('data', onData)
      child.stderr.off('data', onData)
      if (error) reject(error)
      else resolveReady(url)
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.once('exit', onExit)
    child.once('error', finish)
  })
}

try {
  await mkdir(join(installed, '@deepseek-ai'), { recursive: true })
  await symlink(fileURLToPath(new URL('../', import.meta.url)), join(installed, plugin), 'dir')
  await installFixture()
  const patch = join(directory, 'chat.overlay.yml')
  await writeFile(patch, `- id: ui-settings-models
  config:
    credentialOnboarding: false
- insert:
    - id: embedded-chat
      name: "${plugin}"
    - id: embedded-chat-business
      name: ${fixture}
`)
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/(KEY|SECRET|TOKEN|PASSWORD)/i.test(key)))
  host = spawn(cli, ['web', '--patch', patch, '--no-open', '--port', '0'], {
    cwd: directory, env: { ...env, DSH_HOME: home },
  })
  host.stderr.on('data', chunk => { diagnostics.push(String(chunk)) })
  const url = await awaitListening(host)
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  page = await browser.newPage({ viewport: { width: 1280, height: 850 } })
  const pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error.message) })
  page.on('console', message => { if (message.type() === 'error') diagnostics.push(message.text()) })
  page.setDefaultTimeout(12_000)
  await page.goto(url)
  await page.getByRole('dialog', { name: 'Preview Notice' }).getByRole('button', { name: 'Continue' }).click()
  const business = page.locator('[data-chat-fixture]')
  const window = business.locator('[data-agent-chat-window]')
  const dock = business.locator('[data-agent-chat-dock]')
  const editable = '[data-composer-input][contenteditable=true]'
  assert.equal(await window.count(), 0)
  await business.getByRole('button', { name: 'Open task assistant' }).click()
  await window.getByText('Select a conversation').waitFor()
  await business.getByRole('button', { name: 'Select test session' }).click()
  const editor = window.locator(editable)
  await editor.fill('DSH keeps this draft')
  await business.getByRole('button', { name: 'Send empty message' }).click()
  await business.getByText('invalid-message').waitFor()
  assert.equal(await editor.innerText(), 'DSH keeps this draft')

  await dock.getByRole('button', { name: 'Task dock' }).click()
  await dock.getByText('This conversation is open elsewhere').waitFor()
  assert.equal(await dock.locator(editable).count(), 0)
  await window.getByRole('button', { name: 'Hide conversation' }).click()
  await dock.locator(editable).getByText('DSH keeps this draft').waitFor()
  assert.equal(await window.count(), 0)

  await business.getByRole('button', { name: 'Open task assistant' }).click()
  await window.getByText('This conversation is open elsewhere').waitFor()
  const before = await window.boundingBox()
  await window.locator('[data-edge=se]').press('ArrowLeft')
  assert.ok((await window.boundingBox()).width < before.width)
  await dock.getByRole('button', { name: 'Hide conversation' }).click()
  await editor.getByText('DSH keeps this draft').waitFor()
  await page.setViewportSize({ width: 430, height: 540 })
  const narrow = await window.boundingBox()
  assert.ok(narrow.x + narrow.width <= 430)
  assert.ok(narrow.y + narrow.height <= 540)

  const selected = await window.locator('[data-conversation-content]').getAttribute('data-conversation-session')
  assert.ok(selected)
  await window.getByRole('button', { name: 'Open full conversation' }).click()
  await window.waitFor({ state: 'detached' })
  await page.locator(`[data-conversation-session="${selected}"]`).waitFor()
  await business.getByRole('button', { name: 'Open task assistant' }).click()
  await window.getByText('This conversation is open elsewhere').waitFor()
  assert.equal(await window.locator(editable).count(), 0)
  await business.getByRole('button', { name: 'Send test message' }).click()
  await business.getByText('accepted', { exact: true }).waitFor()
  assert.deepEqual(pageErrors, [])
  console.log('Embedded Agent Chat passed against DSH 0.2.2-rc.5')
} catch (error) {
  if (page && !page.isClosed()) {
    const fixture = await page.locator('[data-chat-fixture]').allTextContents()
    const alerts = await page.getByRole('alert').allTextContents()
    const editors = await page.locator('[data-composer-input]').allTextContents()
    console.error('Business fixture:', fixture, 'Alerts:', alerts, 'Editors:', editors)
  }
  console.error(diagnostics.join('\n').slice(-12_000))
  throw error
} finally {
  await browser?.close()
  if (host?.pid !== undefined && host.exitCode === null && host.signalCode === null) {
    const exited = once(host, 'exit')
    host.kill('SIGTERM')
    const timer = setTimeout(() => host.kill('SIGKILL'), 5_000)
    try {
      await exited
    } finally {
      clearTimeout(timer)
    }
  }
  await rm(directory, { recursive: true, force: true })
}
