/** Real DSH 0.2.2-rc.5 compatibility smoke test for Embedded Agent Chat Public API v2. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = createRequire(new URL('../../../../apps/web/package.json', import.meta.url))('playwright')
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild')

const DEFAULT_APP_DSH = '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
const dshBinary = resolve(
  process.argv[2]
    ?? (existsSync(DEFAULT_APP_DSH) ? DEFAULT_APP_DSH : './node_modules/.bin/dsh'),
)
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
const workDir = await mkdtemp(join(tmpdir(), 'dsh-embedded-agent-chat-v2-'))
const dshHome = join(workDir, 'home')

let hostProcess
let browser

async function installSmokePlugin(name, entryRelativePath) {
  const pluginDir = join(workDir, name)
  const libDir = join(pluginDir, 'lib')
  await mkdir(libDir, { recursive: true })
  const built = await build({
    entryPoints: [new URL(entryRelativePath, import.meta.url).pathname],
    outfile: join(libDir, 'client.js'),
    bundle: true,
    write: false,
    jsx: 'automatic',
    format: 'cjs',
    platform: 'browser',
    external: ['react', 'react-dom', '@deepseek-ai/cordis'],
    loader: { '.module.css': 'local-css' },
  })
  const jsText = built.outputFiles.find(file => file.path.endsWith('.js')).text
  const cssText = built.outputFiles.find(file => file.path.endsWith('.css'))?.text ?? ''
  await writeFile(join(pluginDir, 'package.json'), JSON.stringify({
    name,
    version: '0.0.0',
    type: 'module',
    exports: {
      '.': './lib/index.js',
      './client': './lib/client.js',
      './package.json': './package.json',
    },
    dsh: { client: { platform: 'web' } },
  }))
  await writeFile(join(libDir, 'index.js'), 'export function apply() {}\n')
  await writeFile(join(libDir, 'client.js'), `window.__ModuleLoader__.load({
    id: ${JSON.stringify(name)},
    factory(require) {
      var module = { exports: {} };
      const style = document.createElement('style');
      style.textContent = ${JSON.stringify(cssText)};
      document.head.append(style);
      ${jsText}
      return module.exports;
    }
  });\n`)
  const nodeModules = join(dshHome, 'profiles', 'web', 'node_modules')
  await mkdir(nodeModules, { recursive: true })
  await symlink(pluginDir, join(nodeModules, name), 'dir')
}

function waitForWebUrl(child) {
  return new Promise((resolveUrl, rejectUrl) => {
    let buffer = ''
    const timer = setTimeout(() => {
      finish(new Error(`DSH Web server timed out before readiness:\n${buffer}`))
    }, 30_000)
    const onExit = (code) => {
      finish(new Error(`DSH Web server exited before readiness (code ${code}):\n${buffer}`))
    }
    const finish = (error, url) => {
      clearTimeout(timer)
      child.off('exit', onExit)
      child.off('error', finish)
      child.stdout.off('data', onData)
      child.stderr.off('data', onData)
      if (error === undefined) resolveUrl(url)
      else rejectUrl(error)
    }
    const onData = (chunk) => {
      buffer = (buffer + String(chunk)).slice(-16_384)
      const match = buffer.match(/^dsh web: (https?:\/\/[^\s]+)\s/m)
      if (match !== null) finish(undefined, match[1])
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('exit', onExit)
    child.on('error', finish)
  })
}

try {
  // 1. Verify exact DSH 0.2.2-rc.5 CLI version.
  const versionProc = spawn(dshBinary, ['--version'])
  let versionOut = ''
  versionProc.stdout.on('data', chunk => { versionOut += String(chunk) })
  assert.deepEqual(await once(versionProc, 'exit'), [0, null])
  assert.equal(versionOut.trim(), '0.2.2-rc.5')

  // 2. Package and install both the Runtime plugin (apply entry) and business consumer (install reuse).
  await installSmokePlugin('embedded-agent-chat', '../src/client/index.ts')
  await installSmokePlugin('embedded-agent-chat-consumer', './fixture/consumer.client.tsx')

  const overlayPath = join(workDir, 'compat-smoke.overlay.yml')
  await writeFile(overlayPath, `- id: ui-settings-models
  config:
    credentialOnboarding: false
- insert:
    - id: embedded-agent-chat
      name: embedded-agent-chat
    - id: embedded-agent-chat-consumer
      name: embedded-agent-chat-consumer
`)

  hostProcess = spawn(dshBinary, ['web', '--patch', overlayPath, '--no-open', '--port', '0'], {
    cwd: workDir,
    env: { ...process.env, DSH_HOME: dshHome },
  })
  const url = await waitForWebUrl(hostProcess)

  browser = await chromium.launch({ executablePath: chromiumPath, headless: true })
  const page = await browser.newPage({ viewport: { width: 1350, height: 900 } })
  page.setDefaultTimeout(15_000)

  const pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error.message) })

  await page.goto(url)

  // Dismiss initial preview notice if shown.
  const notice = page.getByRole('dialog', { name: 'Preview Notice' })
  try {
    await notice.getByRole('button', { name: 'Continue' }).click({ timeout: 8_000 })
  } catch (_noNotice) {
    // Notice is skipped when profile already accepted it.
  }

  const fixture = page.locator('[data-embedded-chat-fixture]')
  const windowEl = fixture.locator('[data-agent-chat-window]')
  const dockEl = fixture.locator('[data-agent-chat-dock]')
  const dockPanel = fixture.locator('[data-agent-chat-dock-panel]')
  const editorSelector = '[data-composer-input][contenteditable="true"]'
  const windowEditor = windowEl.locator(editorSelector)
  const dockEditor = dockEl.locator(editorSelector)

  // Window starts hidden; Dock launcher starts visible and collapsed.
  await fixture.waitFor()
  assert.equal(await windowEl.count(), 0)
  assert.equal(await dockPanel.count(), 0)
  assert.equal(await dockEl.getByRole('button', { name: 'Task Dock' }).isVisible(), true)

  // Opening Window before selecting a Session shows the empty-binding notice.
  await fixture.getByRole('button', { name: 'Open window' }).click()
  await windowEl.getByText('Select a conversation').waitFor()

  // Select a real DSH Session -> official Conversation & Composer mount in Window.
  await fixture.getByRole('button', { name: 'Select test session' }).click()
  await windowEditor.waitFor()
  await windowEditor.fill('v2 draft preserved in DSH')

  // Programmatic invalid send returns invalid-message.
  await fixture.getByRole('button', { name: 'Send invalid' }).click()
  await fixture.locator('[data-send-status]').getByText('invalid-message').waitFor()

  // Open Dock on the same Session -> Dock shows occupied notice; strictly ONE editable Composer!
  await fixture.getByRole('button', { name: 'Open dock' }).click()
  await dockPanel.getByText('This conversation is open elsewhere').waitFor()
  assert.equal(await fixture.locator(editorSelector).count(), 1)

  // Hide Window -> Window unmounts official editor while keeping Session reference; Dock takes over with draft!
  await windowEl.getByRole('button', { name: 'Hide conversation' }).click()
  await dockEditor.waitFor()
  assert.equal(await dockEditor.innerText(), 'v2 draft preserved in DSH')
  const dockBox = await dockPanel.boundingBox()
  assert.ok(dockBox !== null && dockBox.height > 250)

  // Hide Dock -> unmounts Dock editor; re-open Window -> draft is still preserved!
  await dockPanel.getByRole('button', { name: 'Hide conversation' }).click()
  await dockEditor.waitFor({ state: 'detached' })
  await fixture.getByRole('button', { name: 'Open window' }).click()
  await windowEditor.waitFor()
  assert.equal(await windowEditor.innerText(), 'v2 draft preserved in DSH')

  // Keyboard resize shrinks Window width.
  const beforeResize = await windowEl.boundingBox()
  await windowEl.locator('[data-edge="e"]').press('ArrowLeft')
  const afterResize = await windowEl.boundingBox()
  assert.ok(beforeResize !== null && afterResize !== null && afterResize.width < beforeResize.width)

  // Responsive clamping in narrow dark viewport and medium light viewport.
  for (const [width, colorScheme] of [[390, 'dark'], [900, 'light']]) {
    await page.setViewportSize({ width, height: 760 })
    await page.emulateMedia({ colorScheme })
    await page.waitForFunction(() => {
      const box = document.querySelector('[data-agent-chat-window]')?.getBoundingClientRect()
      return box !== undefined && box.left >= 0 && box.right <= window.innerWidth + 0.5
    })
    assert.equal(await windowEditor.isVisible(), true)
  }

  assert.deepEqual(pageErrors, [])
  console.log('DSH 0.2.2-rc.5 Embedded Agent Chat v2 compatibility smoke passed')
} finally {
  await browser?.close()
  if (hostProcess?.pid !== undefined && hostProcess.exitCode === null && hostProcess.signalCode === null) {
    const exited = once(hostProcess, 'exit')
    const killTimer = setTimeout(() => { hostProcess.kill('SIGKILL') }, 5_000)
    killTimer.unref()
    hostProcess.kill('SIGTERM')
    await exited
    clearTimeout(killTimer)
  }
  await rm(workDir, { recursive: true, force: true })
}
