/** Exercise two separately loaded plugins and the real Conversation under the Web profile. */
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it, onTestFinished } from 'vitest'
import {
  captureStableAria,
  compareOrRefreshGolden,
  launchWebScaffold,
  seedSession,
  watchConsole,
  webSnapshotMode,
} from './scaffold.ts'
import { newEnglishPage, pinBrowserClock, WEB_FIXTURE_TIME } from './support.ts'

const packages = [
  '../../../packages/experimental/embedded-agent-chat',
  './fixtures/plugins/fixture-embedded-chat',
].map(path => ({ dir: fileURLToPath(new URL(path, import.meta.url)), enabled: true }))
const source = new URL('../../../snapshots/web/seeded-history/session.v3.jsonl', import.meta.url)

it('keeps a workspace on Chat when the same main session switches to Trajectory', async () => {
  const scaffold = await launchWebScaffold({ profile: { packages }, developerTools: true })
  try {
    const expected = fileURLToPath(
      new URL('../../../snapshots/web/embedded-agent-chat/panel.expected.md', import.meta.url),
    )
    await seedSession(scaffold, await readFile(source, 'utf8'), 'embedded-session', undefined, {
      createdAt: WEB_FIXTURE_TIME,
    })
    const browser = await chromium.launch()
    try {
      const page = await newEnglishPage(browser, 900)
      await pinBrowserClock(page)
      const observed = watchConsole(page)
      const workspace = page.locator('[data-workspace-fixture]')
      const panel = workspace.getByRole('region', { name: 'Task assistant' })
      const editor = panel.locator('[data-composer-input]')
      const select = workspace.getByRole('button', { name: 'Select' })
      const reopenAfterDismiss = async () => {
        await panel.waitFor({ state: 'detached' })
        await workspace.getByText('Reopen').click()
        await panel.waitFor()
      }
      const moveHandle = panel.getByLabel('Move panel with arrow keys')
      const openFullSession = panel.getByRole('button', { name: 'Open full session' })
      const collapse = panel.getByRole('button', { name: 'Collapse' })
      const tooltip = page.getByRole('tooltip')

      // Select a real, persisted session while the first catalog response is still in flight.
      const catalog = Promise.withResolvers<undefined>()
      let requested = false
      await page.route('**/api/session/list', async (route) => {
        const response = await route.fetch()
        requested = true
        await catalog.promise
        await route.fulfill({ response })
      })
      try {
        await page.goto(scaffold.authenticatedUrl)
        await panel.getByText('Select a session').waitFor()
        await expect.poll(() => requested, { timeout: 15_000 }).toBe(true)
        expect(await openFullSession.isDisabled()).toBe(true)
        await openFullSession.hover()
        await tooltip.getByText('Open full session').waitFor()
        await page.mouse.move(0, 0)
        await moveHandle.focus()
        await page.keyboard.press('Tab')
        expect(await collapse.evaluate(button => document.activeElement === button)).toBe(true)
        await tooltip.getByText('Collapse').waitFor()

        await select.click()
        await reopenAfterDismiss()
        await panel.getByText('Select a session').waitFor({ state: 'detached' })
        expect(await panel.getByText('Connecting to session…').isVisible()).toBe(true)
      } finally {
        catalog.resolve(undefined)
        await page.unrouteAll({ behavior: 'wait' })
      }
      await editor.waitFor()
      const reply = panel.getByText('DONE', { exact: true })
      await reply.waitFor()
      await openFullSession.click()
      const main = page.locator('[data-slot="main.conversation"]')
      await main.locator('[data-conversation-session="embedded-session"]').waitFor()
      await main.getByRole('tab', { name: 'Trajectory' }).click()
      await reopenAfterDismiss()
      await main.getByRole('toolbar', { name: 'Trajectory toolbar' }).waitFor()
      await reply.waitFor()
      expect(await editor.isVisible()).toBe(true)
      expect(await panel.getByRole('toolbar', { name: 'Trajectory toolbar' }).count()).toBe(0)
      const snapshot = await captureStableAria(page, '[data-workspace-fixture] section', scaffold.workspaceCwd)
      await compareOrRefreshGolden(expected, snapshot, webSnapshotMode())
      const original = await editor.elementHandle()
      await collapse.click()
      expect(await original!.evaluate(node => node.isConnected)).toBe(false)
      expect(await panel.count()).toBe(0)
      await workspace.getByText('Reopen').click()
      await editor.waitFor()
      const left = panel.getByLabel('Resize left edge')
      const geometry = async () =>
        panel.evaluate((node) => {
          const { x, y, width, height } = node.getBoundingClientRect()
          const parent = node.parentElement!.getBoundingClientRect()
          return [x - parent.x, y - parent.y, width, height]
        })
      expect(await geometry()).toEqual([24, 40, 540, 560])
      await moveHandle.press('ArrowRight')
      await left.press('ArrowLeft')
      expect(await geometry()).toEqual([24, 40, 550, 560])
      expect(await panel.getByLabel('Resize right edge').count()).toBe(0)
      const drag = async (handle: typeof panel, dx: number, dy: number) => {
        const box = (await handle.boundingBox())!
        const x = box.x + box.width / 2
        const y = box.y + box.height / 2
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + dx, y + dy, { steps: 5 })
        await page.mouse.up()
      }
      await drag(panel.getByLabel('Resize top left corner'), 80, 70)
      expect(await geometry()).toEqual([104, 110, 470, 490])
      await drag(moveHandle, 220, 160)
      expect(await geometry()).toEqual([130, 190, 470, 490])
      await workspace.getByText('Invalid').click()
      await reopenAfterDismiss()
      await panel.getByRole('button', { name: 'Retry' }).waitFor()
      expect(await editor.count()).toBe(0)
      expect(await geometry()).toEqual([130, 190, 470, 490])
      await select.click()
      await reopenAfterDismiss()
      await reply.waitFor()
      await editor.waitFor()
      expect(await geometry()).toEqual([130, 190, 470, 490])
      await page.emulateMedia({ colorScheme: 'dark' })
      await workspace.evaluate((node) => {
        node.style.width = '330px'
      })
      await expect.poll(geometry).toEqual([0, 190, 330, 490])
      await page.reload()
      await expect.poll(geometry).toEqual([130, 190, 470, 490])
      expect(observed.pageErrors).toEqual([])
    } finally {
      await browser.close()
    }
  } finally {
    await scaffold.close()
  }
})

it.skipIf(webSnapshotMode() === 'record')('keeps a running turn across dismissal until the official Esc Esc shortcut stops it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-embedded-stop-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const readyFile = join(dir, 'ready')
  const replayOverride = join(dir, 'override.json')
  await writeFile(replayOverride, JSON.stringify([{ kind: 'hang', readyFile }]))
  const scaffold = await launchWebScaffold({
    profile: { packages },
    replayFixture: fileURLToPath(new URL('../../../snapshots/web/live-interactions/session.v3.jsonl', import.meta.url)),
    replayOverride,
    compareReplaySession: false,
  })
  onTestFinished(() => scaffold.close())
  const reasons: string[] = []
  scaffold.ctx.on('session/event', (_session, event) => {
    if (event.type === 'turn/end') reasons.push(event.data.reason.kind)
  })
  await seedSession(scaffold, await readFile(source, 'utf8'), 'embedded-session')
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await newEnglishPage(browser, 900)
  const observed = watchConsole(page)
  await page.goto(scaffold.authenticatedUrl)
  const workspace = page.locator('[data-workspace-fixture]')
  const panel = workspace.getByRole('region', { name: 'Task assistant' })
  const editor = panel.locator('[data-composer-input]')
  const stop = panel.getByRole('button', { name: 'Stop generating' })
  const reopen = workspace.getByText('Reopen')
  await workspace.getByText('Select', { exact: true }).click()
  await panel.waitFor({ state: 'detached' })
  await reopen.click()
  await editor.fill('Explain how a conversation can continue in the background.')
  await editor.press('Enter')
  await expect.poll(() => existsSync(readyFile), { timeout: 15_000 }).toBe(true)
  await stop.waitFor()
  await page.mouse.click(320, 430)
  await panel.waitFor({ state: 'detached' })
  await reopen.click()
  await stop.waitFor()
  expect(reasons).toEqual([])
  await editor.click()
  await page.keyboard.press('Escape')
  expect(await stop.isVisible()).toBe(true)
  await page.keyboard.press('Escape')
  await expect.poll(() => reasons).toEqual(['aborted'])
  await stop.waitFor({ state: 'detached' })
  expect(await editor.isVisible()).toBe(true)
  expect(observed.pageErrors).toEqual([])
})

it('opens the main chat above a fullscreen document with only the embedded plugin installed', async () => {
  const dir = fileURLToPath(new URL('../../../packages/experimental/embedded-agent-chat', import.meta.url))
  const scaffold = await launchWebScaffold({ profile: { packages: [{ dir, enabled: true }] } })
  try {
    await seedSession(scaffold, await readFile(source, 'utf8'), 'fullscreen-chat')
    await writeFile(join(scaffold.workspaceCwd, 'Review.md'), '# Workspace review')
    const browser = await chromium.launch()
    try {
      const page = await newEnglishPage(browser, 800)
      const observed = watchConsole(page)
      await page.goto(scaffold.authenticatedUrl)
      const group = page.getByText('Ungrouped', { exact: true })
      const row = group.locator('../..')
      if (await row.getAttribute('aria-expanded') !== 'true') await group.click()
      await row.locator('..').locator('[role="treeitem"][aria-selected]').click()
      await page.getByText('DONE', { exact: true }).waitFor()
      await page.locator('[data-sidebar-right-expand]').click()
      const column = page.locator('[data-rightbar-col]')
      await column.locator('[data-sidebar-right-guide-entry="files"]').click()
      await column.getByRole('button', { name: 'Review.md', exact: true }).click()
      const heading = await column.getByText('Workspace review', { exact: true }).elementHandle()
      const icon = page.getByRole('button', { name: 'Current chat', exact: true })
      const chat = page.getByRole('region', { name: 'Current chat' })
      const editor = chat.locator('[data-composer-input]')
      expect(await icon.count()).toBe(0)
      await column.locator('[data-sidebar-right-mode="fullscreen"]').click()
      // A real click catches an overlay painted below the fullscreen document.
      await icon.click()
      await chat.getByText('DONE', { exact: true }).waitFor()
      await editor.waitFor()
      await chat.getByRole('button', { name: 'Collapse', exact: true }).click()
      await icon.click()
      await editor.click()
      await column.getByText('Workspace review', { exact: true }).click()
      await chat.waitFor({ state: 'detached' })
      await icon.click()
      await editor.waitFor()
      await column.locator('[data-sidebar-right-mode="push"]').click()
      await chat.waitFor({ state: 'detached' })
      expect(await icon.count()).toBe(0)
      expect(await heading!.evaluate(node => node.isConnected)).toBe(true)
      await page.setViewportSize({ width: 750, height: 800 })
      await icon.click()
      await editor.waitFor()
      await page.setViewportSize({ width: 1280, height: 800 })
      await chat.waitFor({ state: 'detached' })
      expect(observed.pageErrors).toEqual([])
    } finally {
      await browser.close()
    }
  } finally {
    await scaffold.close()
  }
})
