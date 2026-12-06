/** Run the built plugin and its business consumer in the published DSH Web profile. */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import yaml from 'js-yaml'

const version = '0.2.2-rc.5'
const pkg = '@deepseek-ai/dsh-embedded-agent-chat'
const recordingId = 'cre94-meeting-demo'
const snapshotDir = new URL('../../../../snapshots/web/embedded-agent-chat/', import.meta.url)
const consumer = 'dsh-embedded-agent-chat-business-fixture'
const cli = resolve(process.argv[2] ?? 'dsh')
const manual = process.argv.includes('--manual')
assert.equal(execFileSync(cli, ['--version'], { encoding: 'utf8' }).trim(), version)
const scratch = await mkdtemp(join(tmpdir(), 'embedded-agent-chat-'))
const home = join(scratch, 'dsh')
const plugins = join(home, 'profiles', 'web', 'node_modules')
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/(KEY|SECRET|TOKEN|PASSWORD)/i.test(key)))
let host
let browser
let page
let logs = ''

async function installConsumer() {
  const root = join(plugins, consumer)
  await mkdir(root, { recursive: true })
  const output = await build({
    entryPoints: [fileURLToPath(new URL('./fixtures/business.tsx', import.meta.url))],
    outfile: join(root, 'browser.js'),
    bundle: true,
    write: false,
    format: 'cjs',
    jsx: 'automatic',
    platform: 'browser',
    external: ['react', 'react-dom', '@deepseek-ai/cordis', '@deepseek-ai/dsh-client-store'],
    loader: { '.module.css': 'local-css' },
    define: {
      __EMBEDDED_CHAT_EXPLICIT_INSTALL__: String(manual),
      __EMBEDDED_CHAT_RECORDED_SESSION__: JSON.stringify(recordingId),
    },
  })
  const js = output.outputFiles.find(file => file.path.endsWith('.js')).text
  const css = output.outputFiles.find(file => file.path.endsWith('.css')).text
  await Promise.all([
    writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: consumer,
        version: '0.0.0',
        type: 'module',
        exports: { '.': './host.js', './client': './browser.js', './package.json': './package.json' },
        dsh: { client: { platform: 'web' } },
      }),
    ),
    writeFile(join(root, 'host.js'), 'export function apply() {}\n'),
    writeFile(
      join(root, 'browser.js'),
      [
        'window.__ModuleLoader__.load({',
        'id: ' + JSON.stringify(consumer) + ',',
        'factory(require) {',
        '  const module = { exports: {} };',
        '  const style = document.createElement("style");',
        '  style.textContent = ' + JSON.stringify(css) + ';',
        '  document.head.append(style);',
        js,
        '  return module.exports;',
        '}});',
      ].join('\n'),
    ),
  ])
}

async function seedRecording() {
  const manifest = yaml.load(await readFile(new URL('snapshot.yml', snapshotDir), 'utf8'))
  const rows = (await readFile(new URL(manifest.session.source, snapshotDir), 'utf8'))
    .trimEnd()
    .split('\n')
    .map(line =>
      JSON.parse(line.replace(/\{\{(message|rpc):(\d+)\}\}/g, '$1-cre94-$2').replace(',"tools":"{{tools}}"', '')),
    )
  const [{ version: formatVersion, isSeeded, delegationDepth }, ...events] = rows
  const resolveRelease = createRequire(cli).resolve
  const [{ Context }, persistence] = await Promise.all([
    import(pathToFileURL(resolveRelease('@deepseek-ai/cordis')).href),
    import(pathToFileURL(resolveRelease('@deepseek-ai/dsh-session-persistence-jsonl')).href),
  ])
  const seed = new Context()
  try {
    await seed.plugin(persistence, { root: join(home, 'sessions'), compression: 'none' })
    const handle = await seed.sessionPersistence.create({
      version: formatVersion,
      isSeeded,
      delegationDepth,
      id: recordingId,
      cwd: scratch,
      createdAt: 1,
    })
    try {
      await handle.append(events.map((event, seq) => ({ ...event, seq, time: seq + 1 })))
    } finally {
      await handle.close()
    }
    const { location } = await seed.sessionPersistence.stat(recordingId)
    const path = location.path
    return { path, recording: await readFile(path, 'utf8') }
  } finally {
    await seed.fiber.dispose()
  }
}

function listening(child) {
  return new Promise((resolveReady, reject) => {
    const finish = (error, url) => {
      clearTimeout(timeout)
      child.off('exit', exited)
      child.off('error', failed)
      child.stdout.off('data', read)
      child.stderr.off('data', read)
      if (error) reject(error)
      else resolveReady(url)
    }
    const timeout = setTimeout(() => finish(new Error('DSH Web startup timed out')), 60_000)
    const exited = code => finish(new Error('DSH Web exited during startup with code ' + code))
    const failed = error => finish(error)
    const read = data => {
      const match = /^dsh web: (https?:\/\/\S+)/m.exec(String(data))
      if (match) finish(undefined, match[1])
    }
    child.once('exit', exited)
    child.once('error', failed)
    child.stdout.on('data', read)
    child.stderr.on('data', read)
  })
}

try {
  await mkdir(join(plugins, '@deepseek-ai'), { recursive: true })
  await symlink(fileURLToPath(new URL('..', import.meta.url)), join(plugins, pkg), 'junction')
  await installConsumer()
  const { path: recordingPath, recording } = await seedRecording()
  const patch = join(scratch, 'chat.overlay.yml')
  await writeFile(
    patch,
    [
      '- id: session-persistence-jsonl',
      '  config:',
      '    root: ' + JSON.stringify(join(home, 'sessions')),
      '    compression: none',
      '- id: ui-settings-models',
      '  config:',
      '    credentialOnboarding: false',
      '- insert:',
      ...(manual ? [] : ['    - id: embedded-agent-chat', '      name: ' + JSON.stringify(pkg)]),
      '    - id: embedded-agent-chat-business-fixture',
      '      name: ' + JSON.stringify(consumer),
      '',
    ].join('\n'),
  )
  host = spawn(cli, ['web', '--patch', patch, '--no-open', '--port', '0'], {
    cwd: scratch,
    env: { ...env, DSH_HOME: home },
  })
  const saveLog = data => {
    logs = (logs + String(data)).slice(-32_000)
  }
  host.stderr.on('data', saveLog)
  host.stdout.on('data', saveLog)
  const url = await listening(host)
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  page = await browser.newPage({ viewport: { width: 1280, height: 850 }, locale: 'en-US' })
  const errors = []
  page.on('pageerror', error => {
    errors.push(error.message)
  })
  page.on('console', message => {
    if (message.type() === 'error') saveLog(message.text() + '\n')
  })
  page.setDefaultTimeout(12_000)
  await page.goto(url)
  await page.getByRole('dialog', { name: 'Preview Notice' }).getByRole('button', { name: 'Continue' }).click()
  const business = page.locator('[data-test-business]')
  const floating = business.getByRole('region', { name: 'Test window' })
  const docked = business.getByRole('region', { name: 'Test dock' })
  const composer = '[data-composer-input][contenteditable=true]'
  assert.equal(await floating.count(), 0)
  await business.getByRole('button', { name: 'Open test window' }).click()
  await floating.getByText('Select a session to start').waitFor()
  await business.getByRole('button', { name: 'Choose recorded session' }).click()
  const replyLink = floating.getByRole('link', { name: 'http://127.0.0.1:8790/', exact: true })
  await replyLink.waitFor()
  const expectedReply = await readFile(new URL('reply.expected.md', snapshotDir), 'utf8')
  assert.equal((await replyLink.locator('..').ariaSnapshot()).trim(), expectedReply.trim())
  const persisted = await readFile(recordingPath, 'utf8')
  assert.ok(persisted.startsWith(recording), 'Opening the view preserves all recorded events')
  const appended = persisted.slice(recording.length).trim()
  const appendedTypes = appended === '' ? [] : appended.split('\n').map(line => JSON.parse(line).type)
  // The Host may seal the recorded Session and initialize its permission preset.
  assert.ok(appendedTypes.every(type => type === 'session/end-seed' || type === 'permission/preset'))
  await business.getByRole('button', { name: 'Choose test session' }).click()
  await replyLink.waitFor({ state: 'detached' })
  const editor = floating.locator(composer)
  await editor.fill('Draft retained by DSH')
  await business.getByRole('button', { name: 'Open chat', exact: true }).click()
  await docked.getByText('This session is open in another conversation').waitFor()
  assert.equal(await docked.locator(composer).count(), 0)
  await floating.getByRole('button', { name: 'Hide chat' }).click()
  await docked.locator(composer).getByText('Draft retained by DSH').waitFor()
  await floating.waitFor({ state: 'detached' })
  await docked.getByRole('button', { name: 'Hide chat' }).click()
  await business.getByRole('button', { name: 'Open test window' }).click()
  await editor.getByText('Draft retained by DSH').waitFor()
  const before = await floating.boundingBox()
  await floating.locator('[data-edge=se]').press('ArrowLeft')
  assert.ok((await floating.boundingBox()).width < before.width)
  await page.setViewportSize({ width: 430, height: 540 })
  const narrow = await floating.boundingBox()
  assert.ok(narrow.x + narrow.width <= 430 && narrow.y + narrow.height <= 540)

  const target = await floating.locator('[data-conversation-content]').getAttribute('data-conversation-session')
  assert.ok(target)
  await floating.getByRole('button', { name: 'Open full conversation' }).click()
  await floating.waitFor({ state: 'detached' })
  await page.locator('[data-conversation-session="' + target + '"]').waitFor()
  await business.getByRole('button', { name: 'Submit test prompt' }).click()
  await business.getByText('accepted', { exact: true }).waitFor()
  await floating.getByText('This session is open in another conversation').waitFor()
  assert.equal(await floating.locator(composer).count(), 0)
  assert.deepEqual(errors, [])
  console.log('Embedded Agent Chat passed against DSH ' + version + (manual ? ' (explicit install)' : ' (Loader)'))
} catch (error) {
  if (page !== undefined && !page.isClosed()) {
    console.error('Business view:', await page.locator('[data-test-business]').allTextContents())
  }
  console.error(logs.replace(/token=[^\s&]+/g, 'token=[redacted]'))
  throw error
} finally {
  try {
    await browser?.close()
  } finally {
    if (host?.exitCode === null && host.signalCode === null) {
      const stopped = once(host, 'exit')
      host.kill()
      await stopped
    }
    await rm(scratch, { recursive: true, force: true })
  }
}
