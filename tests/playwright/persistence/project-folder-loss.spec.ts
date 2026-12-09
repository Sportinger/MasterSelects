import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test as plainTest, type Page, type TestInfo } from '@playwright/test'
import { test, expect } from '../fixtures/test'
import { DEFAULT_REPO_ROOT, type BridgeClient } from '../fixtures/bridgeClient'
import type { EditorPage } from '../fixtures/editorPage'
import { frameCodeClip } from '../fixtures/frameCodeMedia'

/**
 * Case 1. The project folder disappears while the project is open (production 3.4.1, 2026-10-29: one
 * Windows session logged "Processed waveform generation failed … could not be found" 1004 times
 * in two hours, plus 79 failed chat audit writes). The editor kept working, so no journey that
 * checks pictures or files noticed.
 *
 * Arrangement: a browser project with a clip that has sound, its source waveform saved. Then the
 * project's folders are removed from the browser's file storage (what a deleted or moved folder
 * does to an open project) and the audio clip is muted through the Volume inspector, which needs
 * a processed waveform the editor can no longer read or save. The user keeps editing: the clip is
 * nudged every two seconds.
 *
 * Oracle: the failed processed waveform is reported (error or warning, never silent) and retried
 * with a pause: at most three attempts within 40 s. Before the fix every edit started a new attempt
 * (21 in 40 s). The shared fixture additionally fails any error repeated more than 20 times.
 *
 * Case 2. The same loss, then the person saves the work elsewhere. The save status must name the
 * problem ("Project files missing", not a retry that can never work) and open Save As; Save As must
 * keep the work on screen, including edits made after the loss. Before the fix Save As tried to copy
 * the vanished project, failed, and left the tab with no project ("Recovery unavailable").
 *
 * Case 3. The browser evicts the site storage (2026-12: the laptop disk filled up; IndexedDB and with
 * it every stored folder handle was gone, localStorage with the recent list survived). Clicking the
 * recent folder project threw "The saved folder access … is unavailable" and the person had to find
 * the folder by hand. Now the click opens the folder picker with the project's own id (Chrome reopens
 * the folder last picked with it), checks the picked folder by its repository id, stores it again
 * under the recent entry and opens the project. A wrong folder is refused, a cancel is no error.
 * The picker is mocked: it records its options and returns origin-private folders standing in for
 * disk folders, which survive the eviction like the real project folder on disk does.
 */
const OBSERVE_MS = 40_000
const EDIT_INTERVAL_MS = 2_000
/** First attempt plus one retry after 15 s fit; a loop starts a new attempt every second or so. */
const MAX_ATTEMPTS_IN_WINDOW = 3
const ATTEMPT = 'Starting processed waveform generation'
/** Every attempt that ends without a waveform must say why (error or warning), never silently. */
const OUTCOME = /Processed waveform (generation failed|not derived)/

interface ClipSummary { id: string; name: string }
interface TrackSummary { clips: ClipSummary[] }
interface TimelineSummary {
  activeCompositionName?: string
  audioTracks: TrackSummary[]
  videoTracks: Array<{ clips: Array<ClipSummary & { startTime: number }> }>
}
interface ClipDetails { waveform: { hasSourcePyramid: boolean; hasProcessedPyramid: boolean } }

interface ArrangedClip { audioClipId: string; videoClipId: string }

async function arrangeClipWithSavedWaveform(bridge: BridgeClient, editorPage: EditorPage, composition: string): Promise<ArrangedClip> {
  const clip = await frameCodeClip({ width: 320, height: 180, fps: 30, seconds: 3, audioHz: 440 })
  return test.step('arrange a clip with sound and its saved source waveform', async () => {
    await bridge.toolData('createComposition', {
      name: composition, width: clip.width, height: clip.height, frameRate: clip.fps, duration: 3, open: true,
    })
    await bridge.toolData('importLocalFiles', {
      paths: [clip.path.replaceAll('\\', '/')], addToTimeline: true, startTime: 0,
    }, { timeoutMs: 60_000 })
    await editorPage.waitForProjectIdle(30_000)
    const timeline = await bridge.toolData<TimelineSummary>('getTimelineState')
    const audioClipId = timeline.audioTracks.flatMap((track) => track.clips)[0]?.id ?? ''
    const videoClipId = timeline.videoTracks.flatMap((track) => track.clips)[0]?.id ?? ''
    expect(videoClipId, 'the imported clip is on the timeline').not.toBe('')
    expect(audioClipId, 'the imported clip has a linked audio clip').not.toBe('')
    await expect.poll(async () => (await bridge.toolData<ClipDetails>('getClipDetails', { clipId: audioClipId }))
      .waveform.hasSourcePyramid, { timeout: 60_000, message: 'the source waveform pyramid was never saved' })
      .toBe(true)
    return { audioClipId, videoClipId }
  })
}

/** What a deleted or moved project folder does to an open browser project. */
async function removeProjectFolders(page: Page, testInfo: TestInfo): Promise<void> {
  await test.step('remove the project folders from the browser file storage', async () => {
    const removal = await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory()
      const names: string[] = []
      for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name)
      // The storage worker may hold a file open for a moment (InvalidModificationError); retry briefly.
      let pending = [...names]
      let failed: string[] = []
      for (let attempt = 0; attempt < 40 && pending.length > 0; attempt += 1) {
        failed = []
        const next: string[] = []
        for (const name of pending) {
          try {
            await root.removeEntry(name, { recursive: true })
          } catch (error) {
            if (error instanceof DOMException && error.name === 'NotFoundError') continue
            next.push(name)
            failed.push(`${name}: ${error instanceof Error ? `${error.name} ${error.message}` : String(error)}`)
          }
        }
        pending = next
        if (pending.length > 0) await new Promise((resolve) => setTimeout(resolve, 250))
      }
      return { names, failed }
    })
    await testInfo.attach('opfs-removal.json', { body: JSON.stringify(removal, null, 2), contentType: 'application/json' })
    expect(removal.names.length, 'the browser project lives in the origin private file system').toBeGreaterThan(0)
    expect(removal.failed, 'every project folder could be removed').toEqual([])
  })
}

test.describe.configure({ timeout: 180_000 })

test(
  'a project folder removed while open does not loop failed waveform saves @module:persistence-history',
  async ({ page, bridge, editorPage, failureEvidence }, testInfo) => {
    const { audioClipId, videoClipId } = await arrangeClipWithSavedWaveform(bridge, editorPage, 'Folder loss')
    await removeProjectFolders(page, testInfo)

    const attempts: string[] = []
    page.on('console', (message) => {
      if (message.text().includes(ATTEMPT)) attempts.push(new Date().toISOString())
    })
    await page.evaluate(() => {
      const logger = (window as unknown as { Logger?: { enable(modules: string): void; setLevel(level: string): void } }).Logger
      logger?.enable('ClipProcessedWaveformAnalysis')
      logger?.setLevel('DEBUG')
    })
    const consoleBefore = failureEvidence.consoleEntries.length

    await test.step('mute the audio clip in the Volume inspector', async () => {
      await bridge.toolData('selectClips', { clipIds: [audioClipId] })
      await page.getByText('Properties', { exact: true }).first().click()
      const mute = page.getByRole('checkbox', { name: 'Mute clip' })
      await expect(mute).toBeVisible({ timeout: 15_000 })
      await mute.check()
      await expect(mute).toBeChecked()
    })

    await test.step('the processed waveform that cannot be saved is retried with a pause, not in a loop', async () => {
      const outcomes = () => failureEvidence.consoleEntries
        .slice(consoleBefore)
        .filter((entry) => OUTCOME.test(entry.text))
      // The first attempt runs about half a second after the mute and must report its outcome.
      await expect.poll(() => outcomes().length, {
        timeout: 15_000, message: 'the failed processed waveform must be reported, not silent',
      }).toBeGreaterThan(0)
      const attemptsBefore = attempts.length
      // The user keeps editing (production: two hours of work). Every edit used to restart the failed
      // job; nudging the clip every two seconds stands in for that work. The fixed window is the
      // oracle (how many attempts within 40 s), not a readiness wait.
      const editsUntil = Date.now() + OBSERVE_MS
      for (let edit = 0; Date.now() < editsUntil; edit += 1) {
        await bridge.toolData('moveClip', { clipId: videoClipId, newStartTime: edit % 2 === 0 ? 0.1 : 0 })
        await page.waitForTimeout(EDIT_INTERVAL_MS)
      }
      const inWindow = attempts.length - attemptsBefore + 1
      await testInfo.attach('processed-waveform-attempts.json', {
        body: JSON.stringify({ attempts, outcomes: outcomes().map((entry) => entry.text.slice(0, 300)) }, null, 2),
        contentType: 'application/json',
      })
      expect(inWindow, `processed waveform attempts within ${OBSERVE_MS / 1000} s`).toBeLessThanOrEqual(MAX_ATTEMPTS_IN_WINDOW)
    })
  },
)

test(
  'Save As keeps the work of a project whose folder was removed while open @module:persistence-history',
  async ({ page, bridge, editorPage }, testInfo) => {
    const { videoClipId } = await arrangeClipWithSavedWaveform(bridge, editorPage, 'Rescue me')
    await removeProjectFolders(page, testInfo)

    const status = page.locator('.toolbar-save-status')
    await test.step('an edit after the loss cannot be saved and the status says why', async () => {
      await bridge.toolData('moveClip', { clipId: videoClipId, newStartTime: 0.5 })
      await expect(status).toHaveText('Project files missing', { timeout: 15_000 })
      await expect(status).toHaveAttribute('title', /moved or deleted on disk/)
    })

    await test.step('the status opens Save As and saves the work as a new project', async () => {
      await status.click()
      const dialog = page.getByRole('dialog').filter({ hasText: 'Save project as' })
      await expect(dialog).toBeVisible()
      await dialog.getByRole('textbox').first().fill('Rescued work')
      await dialog.getByRole('button', { name: 'Save As' }).click()
      await expect(dialog).toBeHidden({ timeout: 30_000 })
      await expect(status).toHaveText(/^Saved - Browser local/, { timeout: 30_000 })
      const timeline = await bridge.toolData<TimelineSummary>('getTimelineState')
      expect(timeline.activeCompositionName, 'the composition that was open stays open').toBe('Rescue me')
      expect(timeline.videoTracks.flatMap((track) => track.clips).map((clip) => clip.startTime),
        'the edit made after the loss is kept').toEqual([0.5])
    })

    await test.step('the saved project reopens with the work after a reload', async () => {
      await page.reload()
      const chooser = page.getByRole('dialog', { name: 'Choose project' })
      await expect(page.locator('.app--editor-layout')).toBeVisible({ timeout: 30_000 })
      if (await chooser.isVisible()) await chooser.getByText('Rescued work', { exact: true }).first().click()
      await expect(chooser).toBeHidden({ timeout: 30_000 })
      await editorPage.waitForProjectIdle(30_000)
      await expect.poll(async () => {
        const timeline = await bridge.toolData<TimelineSummary>('getTimelineState')
        return { composition: timeline.activeCompositionName, starts: timeline.videoTracks.flatMap((track) => track.clips).map((clip) => clip.startTime) }
      }, { timeout: 30_000, message: 'the reopened project holds the composition and the edit' })
        .toEqual({ composition: 'Rescue me', starts: [0.5] })
    })
  },
)

interface PickerCall { id: string | null; mode: string | null; startIn: string | null }
interface StoredRecentEntry { id: string; name: string; handleKey?: string; repositoryId?: string; folderPickerId?: string }

/** Folder pickers that wait for the test: `answerPicker(page, 'Projects')` picks that folder, `null` cancels. */
async function installFolderPickers(page: Page, appVersion: string): Promise<void> {
  await page.addInitScript((version) => {
    let persisted: Record<string, unknown> = {}
    try { persisted = JSON.parse(localStorage.getItem('masterselects-settings') ?? '{}') as Record<string, unknown> } catch { persisted = {} }
    const previous = (typeof persisted.state === 'object' && persisted.state !== null ? persisted.state : {}) as Record<string, unknown>
    localStorage.setItem('masterselects-settings', JSON.stringify({
      ...persisted,
      state: { ...previous, hasSeenTutorial: true, hasSeenTutorialPart2: true, showChangelogOnStartup: false, lastSeenChangelogVersion: version },
      version: typeof persisted.version === 'number' ? persisted.version : 0,
    }))
    const win = window as unknown as Record<string, unknown>
    win.showDirectoryPicker = (options?: { id?: string; mode?: string; startIn?: string | FileSystemHandle }) => {
      const calls = JSON.parse(sessionStorage.getItem('e2e-picker-calls') ?? '[]') as PickerCall[]
      const startIn = typeof options?.startIn === 'string' ? options.startIn : options?.startIn ? `handle:${options.startIn.name}` : null
      calls.push({ id: options?.id ?? null, mode: options?.mode ?? null, startIn })
      sessionStorage.setItem('e2e-picker-calls', JSON.stringify(calls))
      return new Promise<FileSystemDirectoryHandle>((resolve, reject) => {
        win.__e2eAnswerPicker = async (path: string | null) => {
          win.__e2eAnswerPicker = undefined
          if (path === null) { reject(new DOMException('The user aborted a request.', 'AbortError')); return }
          let folder = await navigator.storage.getDirectory()
          for (const part of path.split('/')) folder = await folder.getDirectoryHandle(part, { create: true })
          resolve(folder)
        }
      })
    }
    win.showSaveFilePicker = async () => { throw new DOMException('The user aborted a request.', 'AbortError') }
  }, appVersion)
}

async function answerPicker(page: Page, path: string | null): Promise<void> {
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as { __e2eAnswerPicker?: unknown }).__e2eAnswerPicker),
    { timeout: 30_000, message: 'the folder picker opened' }).toBe('function')
  await page.evaluate((answer) => (window as unknown as { __e2eAnswerPicker: (path: string | null) => Promise<void> }).__e2eAnswerPicker(answer), path)
}

async function pickerCalls(page: Page): Promise<PickerCall[]> {
  return page.evaluate(() => JSON.parse(sessionStorage.getItem('e2e-picker-calls') ?? '[]') as PickerCall[])
}

async function recentEntries(page: Page): Promise<StoredRecentEntry[]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('ms-recent-projects') ?? '[]') as StoredRecentEntry[])
}

/** The stored folder handle of a recent entry, as the app reads it (IndexedDB `MASterSelectsDB`, store `fsHandles`). */
async function storedHandleName(page: Page, key: string): Promise<string | null> {
  return page.evaluate((handleKey) => new Promise<string | null>((resolve, reject) => {
    const open = indexedDB.open('MASterSelectsDB')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      if (!db.objectStoreNames.contains('fsHandles')) { db.close(); resolve(null); return }
      const request = db.transaction('fsHandles', 'readonly').objectStore('fsHandles').get(handleKey)
      request.onsuccess = () => { db.close(); resolve((request.result as { handle?: FileSystemHandle } | undefined)?.handle?.name ?? null) }
      request.onerror = () => { db.close(); reject(request.error) }
    }
  }), key)
}

/** What Chrome's eviction did: every IndexedDB database of the origin is gone; localStorage and the folders on disk stay. */
async function evictSiteDatabases(page: Page, baseURL: string, testInfo: TestInfo): Promise<void> {
  await plainTest.step('the browser evicts the site databases (stored folder handles included)', async () => {
    // Leave the editor first, so no open connection blocks the deletion.
    await page.goto(new URL('/manifest.webmanifest', baseURL).toString(), { waitUntil: 'domcontentloaded' })
    const deleted = await page.evaluate(async () => {
      const names = (await indexedDB.databases()).map((database) => database.name).filter((name): name is string => Boolean(name))
      await Promise.all(names.map((name) => new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name)
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error)
        request.onblocked = () => reject(new Error(`deleting ${name} is blocked`))
      })))
      return names
    })
    await testInfo.attach('evicted-databases.json', { body: JSON.stringify(deleted, null, 2), contentType: 'application/json' })
    expect(deleted, 'the project database existed before the eviction').toContain('MASterSelectsDB')
  })
}

plainTest(
  'a recent folder project whose stored folder access was evicted asks for its folder once and opens it @module:persistence-history',
  async ({ browser, baseURL }, testInfo) => {
    if (!baseURL) throw new Error('baseURL required')
    const appVersion = (JSON.parse(await readFile(path.join(DEFAULT_REPO_ROOT, 'package.json'), 'utf8')) as { version: string }).version
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
    const page = await context.newPage()
    const name = `Frida ${randomUUID().slice(0, 6)}`
    try {
      await installFolderPickers(page, appVersion)
      await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 90_000 })
      const chooser = page.getByRole('dialog', { name: 'Choose project' })
      await expect(chooser).toBeVisible({ timeout: 90_000 })

      const created = await plainTest.step('a new folder project picks its parent folder with its own picker id', async () => {
        await chooser.getByRole('button', { name: 'New project Empty timeline' }).click()
        await chooser.getByRole('textbox', { name: 'Project name' }).fill(name)
        await chooser.getByRole('button', { name: 'Continue', exact: true }).click()
        await answerPicker(page, 'Projects')
        await expect(chooser).toBeHidden({ timeout: 60_000 })
        const call = (await pickerCalls(page)).at(-1)!
        expect(call.id ?? '', 'the parent folder was picked with a per-project id').toMatch(/^ms-p-[a-z0-9]+$/)
        expect(call).toMatchObject({ mode: 'readwrite', startIn: 'documents' })
        await expect.poll(async () => (await recentEntries(page)).find((entry) => entry.name === name)?.folderPickerId ?? null,
          { timeout: 30_000, message: 'the recent entry keeps the picker id' }).toBe(call.id)
        const entry = (await recentEntries(page)).find((candidate) => candidate.name === name)!
        expect(entry.repositoryId, 'the recent entry knows the repository').toBeTruthy()
        expect(await storedHandleName(page, entry.handleKey!)).toBe(name)
        return entry
      })

      await evictSiteDatabases(page, baseURL, testInfo)
      await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 90_000 })
      await expect(chooser, 'without a stored folder the editor asks which project to open').toBeVisible({ timeout: 90_000 })
      const tile = chooser.getByRole('button', { name: new RegExp(name) })
      const callsBefore = (await pickerCalls(page)).length

      await plainTest.step('a wrong folder is refused with a short message and the entry stays', async () => {
        await tile.click()
        await expect(chooser.getByRole('status')).toHaveText(`Confirm the folder of “${name}” in the folder dialog: it was moved, or the browser lost its saved access.`)
        expect((await pickerCalls(page)).slice(callsBefore)).toEqual([{ id: created.folderPickerId, mode: 'readwrite', startIn: 'documents' }])
        await answerPicker(page, 'Elsewhere')
        await expect(chooser.getByRole('alert')).toHaveText(`"Elsewhere" is not the folder of "${name}". Click "${name}" again and choose its project folder.`)
        await expect(tile).toBeVisible()
      })

      await plainTest.step('cancelling the folder dialog shows no error', async () => {
        await tile.click()
        await answerPicker(page, null)
        await expect(chooser.getByRole('status')).toHaveCount(0)
        await expect(chooser.getByRole('alert')).toHaveCount(0)
        await expect(tile).toBeEnabled()
      })

      await plainTest.step('Select at the folder the id reopens (the parent) finds the project, stores it again and opens it', async () => {
        await tile.click()
        await answerPicker(page, 'Projects')
        await expect(chooser).toBeHidden({ timeout: 60_000 })
        await expect(page.locator('.app--editor-layout')).toBeVisible()
        expect((await pickerCalls(page)).slice(callsBefore).map((call) => call.id), 'every recovery used the project id')
          .toEqual([created.folderPickerId, created.folderPickerId, created.folderPickerId])
        const entries = (await recentEntries(page)).filter((entry) => entry.name === name)
        expect(entries, 'the same recent entry, not a new one').toHaveLength(1)
        expect(entries[0]).toMatchObject({ id: created.id, handleKey: created.handleKey, repositoryId: created.repositoryId, folderPickerId: created.folderPickerId })
        await expect.poll(() => storedHandleName(page, created.handleKey!), { timeout: 15_000, message: 'the folder handle is stored again' }).toBe(name)
      })
    } finally {
      await context.close()
    }
  },
)
