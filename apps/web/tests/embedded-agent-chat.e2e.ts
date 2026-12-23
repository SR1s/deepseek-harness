/** Exercise two separately loaded plugins and the real Conversation under the Web profile. */
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Locator } from 'playwright'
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

const embeddedChat = {
  dir: fileURLToPath(new URL('../../../packages/experimental/embedded-agent-chat', import.meta.url)),
  enabled: true,
}
const packages = [
  embeddedChat,
  { dir: fileURLToPath(new URL('./fixtures/plugins/fixture-embedded-chat', import.meta.url)), enabled: true },
]
const source = new URL('../../../snapshots/web/seeded-history/session.v3.jsonl', import.meta.url)

function panelGeometry(panel: Locator) {
  return panel.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    const parent = node.parentElement!.getBoundingClientRect()
    return [x - parent.x, y - parent.y, width, height]
  })
}

it('cycles the plugin page panel from its displayed height in wide, narrow and short workspaces', async () => {
  const scaffold = await launchWebScaffold({ profile: { packages: [embeddedChat] } })
  onTestFinished(() => scaffold.close())
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await newEnglishPage(browser, 782)
  const observed = watchConsole(page)
  await page.goto(scaffold.authenticatedUrl)
  await page.getByRole('navigation', { name: 'Global panels' }).getByRole('button', { name: 'Plugins', exact: true }).click()
  const open = page.getByRole('button', { name: 'Session', exact: true })
  const prompt = page.getByRole('button', { name: 'Write a message' })
  const minimize = page.getByRole('button', { name: 'Minimize', exact: true })
  await open.click()
  await page.mouse.click(320, 430)
  await prompt.waitFor()
  await minimize.click()
  await open.click()
  await prompt.click()
  const panel = page.getByRole('region', { name: 'Session', exact: true })
  const title = panel.getByRole('heading', { name: 'Session' })
  const geometry = () => panelGeometry(panel)
  // The plugin page leaves a 16px margin on each side of the workspace.
  await expect.poll(geometry).toEqual([1088, 150, 560, 600])
  await title.dblclick()
  await expect.poll(geometry).toEqual([948, 0, 700, 750])
  await title.dblclick()
  await expect.poll(geometry).toEqual([1200, 270, 448, 480])
  await title.dblclick()
  await expect.poll(geometry).toEqual([1088, 150, 560, 600])
  await panel.getByLabel('Move panel with arrow keys').press('ArrowLeft')
  await panel.getByLabel('Resize top edge').press('ArrowDown')
  await expect.poll(geometry).toEqual([1078, 160, 560, 590])
  await title.dblclick()
  await expect.poll(geometry).toEqual([1078, 150, 560, 600])
  await page.mouse.click(320, 430)
  await prompt.waitFor()
  expect(await panel.isVisible()).toBe(false)
  await prompt.click()
  await minimize.click()
  await open.click()
  await prompt.click()
  await expect.poll(geometry).toEqual([1078, 150, 560, 600])
  await page.setViewportSize({ width: 400, height: 932 })
  await expect.poll(geometry).toEqual([0, 150, 368, 600])
  await title.dblclick()
  await expect.poll(geometry).toEqual([0, 30, 368, 720])
  await page.setViewportSize({ width: 400, height: 320 })
  await expect.poll(geometry).toEqual([0, 0, 368, 288])
  await title.dblclick()
  await expect.poll(geometry).toEqual([48, 0, 320, 288])
  await title.dblclick()
  expect(await geometry()).toEqual([48, 0, 320, 288])
  expect(observed.pageErrors).toEqual([])
})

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
      const geometry = () => panelGeometry(panel)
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
      await panel.getByRole('heading', { name: 'Task assistant' }).dblclick()
      await expect.poll(geometry).toEqual([92, 136, 508, 544])
      await page.reload()
      await expect.poll(geometry).toEqual([92, 136, 508, 544])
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
  const original = await editor.elementHandle()
  const draft = 'Keep this draft while the previous task is running. '.repeat(4)
  await editor.fill(draft)
  const queue = panel.getByRole('button', { name: 'Queue message' })
  await queue.waitFor()
  const title = panel.getByRole('heading', { name: 'Task assistant' })
  for (const height of [600, 435, 544]) {
    await title.dblclick()
    await expect.poll(async () => (await panelGeometry(panel))[3]).toBe(height)
    expect(await editor.evaluate((node, before) => node === before, original)).toBe(true)
    expect(await editor.textContent()).toBe(draft)
    expect(await queue.isVisible()).toBe(true)
    expect(reasons).toEqual([])
  }
  await editor.press('ControlOrMeta+a')
  await editor.press('Backspace')
  await expect.poll(() => editor.textContent()).toBe('')
  await stop.waitFor()
  await page.mouse.click(320, 430)
  await panel.waitFor({ state: 'detached' })
  await reopen.click()
  await stop.waitFor()
  expect(reasons).toEqual([])
  await panel.getByRole('button', { name: 'Open full session' }).click()
  await page.locator('[data-slot="main.conversation"] [data-conversation-session="embedded-session"]').waitFor()
  await page.getByRole('navigation', { name: 'Global panels' }).getByRole('button', { name: 'Plugins', exact: true }).click()
  const entry = page.getByRole('button', { name: 'Session', exact: true })
  const prompt = page.getByRole('button', { name: 'Write a message' })
  const dock = page.getByRole('region', { name: 'Session', exact: true })
  const input = dock.locator('[data-composer-input]')
  await entry.click()
  await prompt.click()
  const node = await input.elementHandle()
  await expect.poll(() => input.evaluate(el => el === document.activeElement)).toBe(true)
  await input.fill(draft)
  await page.mouse.click(320, 430)
  await prompt.click()
  await dock.getByRole('button', { name: 'Minimize' }).click()
  await entry.click()
  await prompt.click()
  expect(await input.evaluate((el, before) => el === before && el === document.activeElement, node)).toBe(true)
  expect(await input.textContent()).toBe(draft)
  expect(reasons).toEqual([])
  await input.press('ControlOrMeta+a')
  await input.press('Backspace')
  const dockStop = dock.getByRole('button', { name: 'Stop generating' })
  await dockStop.waitFor()
  await page.keyboard.press('Escape')
  expect(await dockStop.isVisible()).toBe(true)
  await page.keyboard.press('Escape')
  await expect.poll(() => reasons).toEqual(['aborted'])
  await dockStop.waitFor({ state: 'detached' })
  expect(await input.isVisible()).toBe(true)
  expect(observed.pageErrors).toEqual([])
})
