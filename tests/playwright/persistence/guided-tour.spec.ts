import { test, expect } from '../fixtures/test'

/**
 * Written without a browser at hand (2026-12-08) and not run yet: check selectors on the first run.
 *
 * Production 3.4.3/3.4.4: the guided tour's demo clip stayed in an open transaction. Later demo steps
 * failed with "Entity clip/… belongs to another transaction", and every New project after the tour
 * failed with "Editor transaction remains open during session cleanup".
 *
 * Journey: run the Timeline Basics tour over several steps, end it, create a new project.
 * Oracle: the demo clip is on the timeline during the tour and gone afterwards, the new project opens,
 * and nothing reports a blocked edit.
 */
interface Timeline { videoTracks: Array<{ clips: Array<{ id: string }> }> }
const BLOCKED_EDIT = /belongs to another transaction|transaction remains open|Finish or cancel open gestures/

test(
  'the guided tour leaves no demo clip and no open edit behind, so a new project opens @module:persistence-history',
  async ({ page, bridge, editorPage, failureEvidence }) => {
    test.setTimeout(120_000)
    const clipCount = async () => (await bridge.toolData<Timeline>('getTimelineState')).videoTracks.flatMap((track) => track.clips).length
    const before = await clipCount()

    await test.step('run the Timeline Basics tour', async () => {
      await page.evaluate(() => window.dispatchEvent(new Event('open-tutorial-campaigns')))
      await page.locator('.tutorial-campaign-backdrop').getByText('Timeline Basics', { exact: true }).click()
      const progress = page.locator('.guided-step-hud-count')
      await expect(progress).toContainText('Step 1 /')
      for (const step of [2, 3, 4]) {
        // Any click outside the callout goes on.
        await page.locator('.guided-input-shield').click({ position: { x: 20, y: 500 } })
        await expect(progress).toContainText(`Step ${step} /`)
      }
      await expect.poll(clipCount, { message: 'the tour shows its demo clip' }).toBe(before + 1)
    })

    await test.step('end the tour', async () => {
      await page.getByRole('button', { name: 'End walkthrough' }).click()
      await expect(page.locator('.guided-step-hud-count')).toBeHidden()
      await expect.poll(clipCount, { message: 'the demo clip is gone' }).toBe(before)
    })

    await test.step('create a new project', async () => {
      await page.getByRole('button', { name: 'File', exact: true }).click()
      await page.getByText('New Project...', { exact: true }).click()
      const dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox') })
      await dialog.getByRole('textbox').first().fill('After the tour')
      await dialog.getByRole('textbox').first().press('Enter')
      await expect(dialog).toBeHidden({ timeout: 30_000 })
      await editorPage.waitForProjectIdle(30_000)
      await expect(page.getByText('After the tour').first()).toBeVisible()
    })
    expect(failureEvidence.consoleEntries.map((entry) => entry.text).filter((text) => BLOCKED_EDIT.test(text))).toEqual([])
  },
)
