/** Exercise two separately loaded plugins and the real Conversation under the Web profile. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import {
  captureStableAria,
  compareOrRefreshGolden,
  launchWebScaffold,
  seedSession,
  watchConsole,
  webSnapshotMode,
} from './scaffold.ts'
import { newEnglishPage, pinBrowserClock, WEB_FIXTURE_TIME } from './support.ts'

it('keeps a workspace on Chat when the same main session switches to Trajectory', async () => {
  const packages = [
    '../../../packages/experimental/embedded-agent-chat',
    './fixtures/plugins/fixture-embedded-chat',
  ].map(path => ({ dir: fileURLToPath(new URL(path, import.meta.url)), enabled: true }))
  const scaffold = await launchWebScaffold({ profile: { packages }, developerTools: true })
  try {
    const source = new URL('../../../snapshots/web/seeded-history/session.v3.jsonl', import.meta.url)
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
      await page.goto(scaffold.authenticatedUrl)
      const workspace = page.locator('[data-workspace-fixture]')
      const panel = workspace.getByRole('region', { name: 'Task assistant' })
      const editor = panel.locator('[data-composer-input]')
      const select = workspace.getByRole('button', { name: 'Select' })
      await panel.getByText('Select a session').waitFor()
      await workspace.getByText('Invalid').click()
      await panel.getByRole('button', { name: 'Retry' }).waitFor()
      await select.click()
      await editor.waitFor()
      const reply = panel.getByText('DONE', { exact: true })
      await reply.waitFor()
      await panel.getByRole('button', { name: 'Open full session' }).click()
      const main = page.locator('[data-slot="main.conversation"]')
      await main.locator('[data-conversation-session="embedded-session"]').waitFor()
      await main.getByRole('tab', { name: 'Trajectory' }).click()
      await main.getByRole('toolbar', { name: 'Trajectory toolbar' }).waitFor()
      expect(await reply.isVisible()).toBe(true)
      expect(await editor.isVisible()).toBe(true)
      expect(await panel.getByRole('toolbar', { name: 'Trajectory toolbar' }).count()).toBe(0)
      const snapshot = await captureStableAria(page, '[data-workspace-fixture] section', scaffold.workspaceCwd)
      await compareOrRefreshGolden(expected, snapshot, webSnapshotMode())
      const original = await editor.elementHandle()
      await panel.getByRole('button', { name: 'Collapse' }).click()
      expect(await original!.evaluate(node => node.isConnected)).toBe(false)
      expect(await panel.count()).toBe(0)
      await workspace.getByText('Reopen').click()
      await editor.waitFor()
      const title = panel.getByLabel('Move panel with arrow keys')
      const left = panel.getByLabel('Resize left edge')
      const geometry = async () =>
        panel.evaluate((node) => {
          const { x, y, width, height } = node.getBoundingClientRect()
          const parent = node.parentElement!.getBoundingClientRect()
          return [x - parent.x, y - parent.y, width, height]
        })
      expect(await geometry()).toEqual([24, 40, 540, 560])
      await title.press('ArrowRight')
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
      await drag(title, 220, 160)
      expect(await geometry()).toEqual([130, 190, 470, 490])
      await workspace.getByText('Invalid').click()
      await panel.getByRole('button', { name: 'Retry' }).waitFor()
      expect(await editor.count()).toBe(0)
      expect(await geometry()).toEqual([130, 190, 470, 490])
      await select.click()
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
