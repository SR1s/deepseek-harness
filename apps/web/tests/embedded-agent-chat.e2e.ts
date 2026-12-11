/** Embedded Agent Chat in the real DSH Web profile and Client Loader. */
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import { createChatScrollFixture } from './chat-scroll-fixture.ts'
import { compareOrRefreshGolden, launchWebScaffold, seedSession, watchConsole, webSnapshotMode } from './scaffold.ts'

it('renders the official Chat and Composer, isolated from the main Conversation View selection', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: [
      fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
      fileURLToPath(new URL('./embedded-agent-chat.overlay.yml', import.meta.url)),
    ],
    extraInstallAnchors: [
      fileURLToPath(new URL('./fixtures/plugins/fixture-embedded-agent-chat/package.json', import.meta.url)),
    ],
  })
  try {
    const log = createChatScrollFixture({ markerPrefix: 'EMBEDDED_CHAT', title: 'Embedded Chat smoke', turns: 2 })
    await seedSession(scaffold, log.log, 'embedded-agent-chat-web')
    const browser = await chromium.launch()
    try {
      const page = await browser.newPage({ viewport: { width: 1400, height: 1050 }, locale: 'en-US' })
      const tripwire = watchConsole(page)
      await page.goto(scaffold.authenticatedUrl)
      const panel = page.getByRole('region', { name: 'Task chat', exact: true })
      const message = panel.getByText(log.markers.assistant(2), { exact: false }).last()
      const composer = panel.locator('[data-composer-input][contenteditable="true"]')
      await message.waitFor({ timeout: 30_000 })
      await composer.waitFor()
      const originalComposer = await composer.elementHandle()
      const lines = [`Expanded transcript visible: ${String(await message.isVisible())}`]

      await page.getByRole('button', { name: 'Open full session', exact: true }).click()
      const main = page.locator('[data-slot="main"]')
      await main.getByText(log.markers.assistant(2), { exact: false }).last().waitFor()
      const trajectory = page.getByRole('tab', { name: 'Trajectory', exact: true })
      await trajectory.click()
      await page.getByRole('toolbar', { name: 'Trajectory toolbar' }).waitFor()
      const panelTrajectory = panel.getByRole('toolbar', { name: 'Trajectory toolbar' })
      lines.push(`Main Trajectory selected: ${await trajectory.getAttribute('aria-selected')}`)
      lines.push(`Embedded transcript still visible: ${String(await message.isVisible())}`)
      lines.push(`Embedded Trajectory toolbars: ${await panelTrajectory.count()}`)
      expect(await message.isVisible()).toBe(true)
      expect(await panelTrajectory.count()).toBe(0)
      expect(await composer.evaluate((element, initial) => element === initial, originalComposer)).toBe(true)

      const before = (await panel.boundingBox())!
      const drag = panel.getByRole('group', { name: 'Move chat panel with the arrow keys' })
      const handle = (await drag.boundingBox())!
      await page.mouse.move(handle.x + 40, handle.y + 16)
      await page.mouse.down()
      await page.mouse.move(handle.x + 80, handle.y + 31, { steps: 4 })
      await page.mouse.up()
      await expect.poll(async () => (await panel.boundingBox())!.x).toBeGreaterThan(before.x + 30)
      const beforeResize = (await panel.boundingBox())!
      expect(beforeResize.x).toBeLessThanOrEqual(before.x + 40)
      await panel.getByRole('button', { name: 'Resize top-left corner with the arrow keys' }).press('ArrowLeft')
      const keyboardResized = (await panel.boundingBox())!
      expect(keyboardResized.width).toBeCloseTo(beforeResize.width + 10)
      expect(keyboardResized.x + keyboardResized.width).toBeCloseTo(beforeResize.x + beforeResize.width)

      const corner = (await panel.locator('[data-direction="top-left"]').boundingBox())!
      await page.mouse.move(corner.x + 6, corner.y + 6)
      await page.mouse.down()
      await page.mouse.move(corner.x - 9, corner.y - 9, { steps: 4 })
      await page.mouse.up()
      await expect.poll(async () => (await panel.boundingBox())!.height).toBeGreaterThan(keyboardResized.height + 10)
      const resized = (await panel.boundingBox())!
      expect(resized.width).toBeGreaterThan(keyboardResized.width + 10)
      expect(resized.x + resized.width).toBeCloseTo(keyboardResized.x + keyboardResized.width)
      expect(resized.y + resized.height).toBeCloseTo(keyboardResized.y + keyboardResized.height)

      await panel.getByRole('button', { name: 'Collapse chat' }).click()
      await panel.waitFor({ state: 'detached' })
      const wasUnmounted = await originalComposer!.evaluate(element => !element.isConnected)
      expect(wasUnmounted).toBe(true)
      lines.push(`Collapsed Composer unmounted: ${String(wasUnmounted)}`)
      await page.getByRole('button', { name: 'Show task chat' }).click()
      await message.waitFor()
      expect(await panel.boundingBox()).toEqual(resized)
      expect(await composer.evaluate((element, initial) => element !== initial, originalComposer)).toBe(true)
      await originalComposer?.dispose()
      expect(tripwire.pageErrors).toEqual([])
      expect(tripwire.warnings).toEqual([])
      await compareOrRefreshGolden(fileURLToPath(new URL('./expected/embedded-agent-chat/official-content.expected.md', import.meta.url)),
        lines.join('\n'), webSnapshotMode())
    } finally {
      await browser.close()
    }
  } finally {
    await scaffold.close()
  }
})
