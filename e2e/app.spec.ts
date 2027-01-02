import { expect, test } from '@playwright/test'

const seedNotes = [{
  id: 'base-note', title: 'Base note', body: 'Original', folder: 'Inbox', tags: [], status: 'active', createdAt: 1, updatedAt: 1,
}]

async function seed(context: import('@playwright/test').BrowserContext) {
  await context.addInitScript((notes) => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(notes))
  }, seedNotes)
}

test('separate tabs keep additions and edits to different notes', async ({ browser, baseURL }) => {
  const context = await browser.newContext()
  await seed(context)
  const first = await context.newPage()
  await first.goto(baseURL!)
  await expect(first.getByRole('textbox', { name: 'Note title' })).toHaveValue('Base note')
  const second = await context.newPage()
  await second.goto(baseURL!)
  await expect(second.getByRole('textbox', { name: 'Note title' })).toHaveValue('Base note')

  await first.locator('.top-actions [aria-label="New note"]').click()
  await first.getByRole('textbox', { name: 'Note title' }).fill('Added in tab one')
  await expect.poll(() => first.evaluate(() => JSON.parse(localStorage.getItem('terminote.notes.v1') || '[]').length)).toBe(2)

  await second.locator('[data-note-id="base-note"]').click()
  await second.getByRole('textbox', { name: 'Note title' }).fill('Edited in tab two')
  await expect.poll(() => second.evaluate(() => {
    const notes = JSON.parse(localStorage.getItem('terminote.notes.v1') || '[]')
    return notes.some((note: { title: string }) => note.title === 'Added in tab one') && notes.some((note: { title: string }) => note.title === 'Edited in tab two')
  })).toBe(true)
  await context.close()
})

test('installed shell reloads offline after first successful load', async ({ browser, baseURL }) => {
  const context = await browser.newContext()
  await seed(context)
  const page = await context.newPage()
  await page.goto(baseURL!)
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue('Base note')
  const manifest = await page.evaluate(async () => fetch(new URL('manifest.webmanifest', location.href)).then((response) => response.json()))
  expect(manifest.display).toBe('standalone')
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(['192x192', '512x512'])
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue('Base note')
  await context.close()
})

test('changelog page shows the beta version and returns to notes', async ({ browser, baseURL }) => {
  const context = await browser.newContext()
  await seed(context)
  const page = await context.newPage()
  await page.goto(baseURL!)
  await page.getByRole('button', { name: 'Open changelog' }).click()
  await expect(page.getByRole('heading', { name: 'Terminote v0.1.0-beta.10' })).toBeVisible()
  await expect(page.getByText('December 25 beta of Terminote: single-note & folder slide presentations, TUI pane frames, dynamic corner radius (default squared), fenced code blocks, real-time PWA updates, empty-by-default folders, viewport-safe tooltips, and MIT open-source release.')).toBeVisible()
  await page.getByRole('button', { name: 'Back to notes' }).click()
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue('Base note')
  await context.close()
})

test('backup actions are collected in the top-bar kebab menu', async ({ browser, baseURL }) => {
  const context = await browser.newContext()
  await seed(context)
  const page = await context.newPage()
  await page.goto(baseURL!)
  await page.getByRole('button', { name: 'Import and export' }).click()
  const menu = page.getByRole('menu', { name: 'Import and export' })
  await expect(menu.getByRole('menuitem')).toHaveCount(3)
  await expect(menu.getByRole('menuitem', { name: 'Export all data' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Import data' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Import folder' })).toBeVisible()
  await context.close()
})

test('folder connector reaches icon and accordion follows folder name', async ({ browser, baseURL }) => {
  const context = await browser.newContext()
  await context.addInitScript(() => {
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Root', 'Root/Parent', 'Root/Parent/Leaf', 'Root/Sibling']))
  })
  const page = await context.newPage()
  await page.goto(baseURL!)
  const leaf = page.locator('button[data-folder-name="Root/Parent/Leaf"]')
  const geometry = await leaf.evaluate((button) => {
    const gutter = button.querySelector('.folder-tree-gutter')!.getBoundingClientRect()
    const disclosure = button.querySelector('.tree-chevron')!.getBoundingClientRect()
    const icon = button.querySelector('.folder-icon')!.getBoundingClientRect()
    const label = button.querySelector('.folder-label')!.getBoundingClientRect()
    const segments = button.querySelectorAll('.folder-tree-segment')
    const elbow = segments[segments.length - 1]
    return { gutterRight: gutter.right, iconLeft: icon.left, elbowEnd: elbow.getBoundingClientRect().left + 18, labelRight: label.right, disclosureLeft: disclosure.left, segments: segments.length }
  })
  expect(Math.abs(geometry.gutterRight - geometry.iconLeft)).toBeLessThan(1)
  expect(geometry.segments).toBe(2)
  expect(Math.abs(geometry.elbowEnd - geometry.iconLeft)).toBeLessThan(1)
  expect(geometry.labelRight).toBeLessThanOrEqual(geometry.disclosureLeft)
  const rootStem = await page.locator('.folder-row').filter({ has: page.locator('button[data-folder-name="Root"]') }).locator('.folder-tree-parent-stem').boundingBox()
  const parentBranch = await page.locator('button[data-folder-name="Root/Parent"] .folder-tree-segment').last().boundingBox()
  const parentStem = await page.locator('.folder-row').filter({ has: page.locator('button[data-folder-name="Root/Parent"]') }).locator('.folder-tree-parent-stem').boundingBox()
  const leafBranch = await leaf.locator('.folder-tree-segment').last().boundingBox()
  expect(Math.abs((rootStem!.x + 7) - (parentBranch!.x + 7))).toBeLessThan(1)
  expect(Math.abs((parentStem!.x + 7) - (leafBranch!.x + 7))).toBeLessThan(1)
  expect(Math.abs((rootStem!.y + rootStem!.height) - parentBranch!.y)).toBeLessThan(1)
  expect(Math.abs((parentStem!.y + parentStem!.height) - leafBranch!.y)).toBeLessThan(1)
  const parent = page.locator('button[data-folder-name="Root/Parent"]')
  await expect(parent).toHaveAttribute('aria-expanded', 'true')
  await parent.click({ position: { x: 5, y: 17 } })
  await expect(parent).toHaveAttribute('aria-expanded', 'false')
  await expect(leaf).toHaveCount(0)
  await parent.click({ position: { x: 5, y: 17 } })
  await expect(parent).toHaveAttribute('aria-expanded', 'true')
  await expect(leaf).toBeVisible()
  await context.close()
})

test('confirmation modal supports arrow selection and y/n shortcuts', async ({ browser, baseURL }) => {
  const context = await browser.newContext()
  await seed(context)
  const page = await context.newPage()
  await page.goto(baseURL!)
  await page.locator('[data-note-id="base-note"]').hover()
  await page.getByRole('button', { name: 'Move to Trash' }).click()
  const dialog = page.getByRole('dialog', { name: 'Move note to Trash?' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(dialog.getByRole('button', { name: 'Move to Trash' })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('n')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-note-id="base-note"]')).toBeVisible()

  await page.locator('[data-note-id="base-note"]').hover()
  await page.getByRole('button', { name: 'Move to Trash' }).click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('y')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-note-id="base-note"]')).toHaveCount(0)
  await context.close()
})

test('present view scrolls long note content cleanly without cropping behind the HUD', async ({ browser, baseURL }) => {
  const longBody = Array.from({ length: 24 }, (_, idx) => `Paragraph ${idx + 1}: Detailed content line for slide scroll verification.`).join('\n\n')
  const context = await browser.newContext()
  await context.addInitScript((body) => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([{
      id: 'long-note', title: 'Long presentation note', body, folder: '', tags: [], status: 'active', createdAt: 1, updatedAt: 1,
    }]))
  }, longBody)
  const page = await context.newPage()
  await page.goto(baseURL!)

  await page.locator('.editor-present-button').click()
  const dialog = page.getByRole('dialog', { name: 'Presenting: Long presentation note' })
  await expect(dialog).toBeVisible()

  // Present view text content is left-aligned (even on cover / single-slide notes)
  const alignments = await dialog.evaluate((el) => ({
    canvas: getComputedStyle(el.querySelector('.slide-canvas')!).textAlign,
    markdown: getComputedStyle(el.querySelector('.slide-markdown')!).textAlign,
  }))
  expect(alignments.canvas).toBe('left')
  expect(alignments.markdown).toBe('left')

  const viewport = dialog.locator('.slide-deck-viewport')
  const metrics = await viewport.evaluate((el) => ({
    clientHeight: el.clientHeight,
    scrollHeight: el.scrollHeight,
    scrollTop: el.scrollTop,
  }))
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight)

  // ArrowDown scrolls the long single slide downward
  await page.keyboard.press('ArrowDown')
  const scrolledTop = await viewport.evaluate((el) => el.scrollTop)
  expect(scrolledTop).toBeGreaterThan(0)

  // Scroll all the way to the bottom and verify the final paragraph is fully visible above the HUD
  await viewport.evaluate((el) => { el.scrollTop = el.scrollHeight })
  const lastPara = dialog.getByText('Paragraph 24: Detailed content line for slide scroll verification.')
  const lastBox = (await lastPara.boundingBox())!
  const hudBox = (await dialog.locator('.slide-hud').boundingBox())!
  expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(hudBox.y)

  await context.close()
})

test('Sync & Agent Bridge modal never overflows horizontally on Claude Code or Codex tabs', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await page.goto(baseURL!)

  await page.getByRole('button', { name: 'Sync and agent bridge' }).click()
  const dialog = page.getByRole('dialog', { name: 'Sync & Agent Bridge' })
  await expect(dialog).toBeVisible()

  for (const tabLabel of ['[antigravity]', '[claude code]', '[codex cli]']) {
    await dialog.getByRole('tab', { name: tabLabel }).click()
    const overflow = await dialog.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const closeBtn = el.querySelector<HTMLElement>('.modal-actions button')?.getBoundingClientRect()
      const copyBtns = [...el.querySelectorAll<HTMLElement>('.sync-copy-button')].map((b) => b.getBoundingClientRect())
      const tabRect = el.querySelector<HTMLElement>('.sync-agent-tabs')?.getBoundingClientRect()
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        closeRightDiff: closeBtn ? closeBtn.right - rect.right : 0,
        maxCopyRightDiff: Math.max(...copyBtns.map((r) => r.right - rect.right)),
        tabRightDiff: tabRect ? tabRect.right - rect.right : 0,
      }
    })
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)
    expect(overflow.closeRightDiff).toBeLessThanOrEqual(0)
    expect(overflow.maxCopyRightDiff).toBeLessThanOrEqual(0)
    expect(overflow.tabRightDiff).toBeLessThanOrEqual(0)
  }

  await context.close()
})

test('keyboard shortcuts modal stays inside viewport and scrolls its shortcut list without cropping [close]', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  await page.goto(baseURL!)

  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click()
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(dialog).toBeVisible()

  const geometry = await dialog.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const list = el.querySelector<HTMLElement>('.keybind-list')
    const closeRect = el.querySelector<HTMLElement>('.modal-actions button')?.getBoundingClientRect()
    return {
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      closeBottom: closeRect ? closeRect.bottom : 0,
      closeTop: closeRect ? closeRect.top : 0,
      listScrollHeight: list ? list.scrollHeight : 0,
      listClientHeight: list ? list.clientHeight : 0,
      listScrollWidth: list ? list.scrollWidth : 0,
      listClientWidth: list ? list.clientWidth : 0,
    }
  })

  expect(geometry.top).toBeGreaterThanOrEqual(0)
  expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewportHeight)
  expect(geometry.left).toBeGreaterThanOrEqual(0)
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth)
  expect(geometry.closeTop).toBeGreaterThanOrEqual(0)
  expect(geometry.closeBottom).toBeLessThanOrEqual(geometry.viewportHeight)
  expect(geometry.listScrollWidth).toBeLessThanOrEqual(geometry.listClientWidth + 1)
  expect(geometry.listScrollHeight).toBeGreaterThan(geometry.listClientHeight)

  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await context.close()
})

test('font picker dynamically loads bundled @font-face presets and applies them across body and code elements', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await seed(context)
  const page = await context.newPage()
  await page.goto(baseURL!)

  // Select IBM Plex Mono and verify both CSS fontFamily and real loaded @font-face
  await page.getByRole('button', { name: 'Choose font' }).click()
  await page.getByRole('menuitem', { name: 'IBM Plex Mono' }).click()
  await page.evaluate(async () => {
    await document.fonts.load('16px "IBM Plex Mono"')
    await document.fonts.ready
  })
  const ibm = await page.evaluate(() => ({
    bodyFont: getComputedStyle(document.body).fontFamily,
    kbdFont: getComputedStyle(document.querySelector('button')!).fontFamily,
    loaded: document.fonts.check('16px "IBM Plex Mono"'),
  }))
  expect(ibm.bodyFont).toContain('IBM Plex Mono')
  expect(ibm.kbdFont).toContain('IBM Plex Mono')
  expect(ibm.loaded).toBe(true)

  // Switch to Fira Code and confirm dynamic switch + real loaded @font-face
  await page.getByRole('button', { name: 'Choose font' }).click()
  await page.getByRole('menuitem', { name: 'Fira Code' }).click()
  await page.evaluate(async () => {
    await document.fonts.load('16px "Fira Code"')
    await document.fonts.ready
  })
  const fira = await page.evaluate(() => ({
    bodyFont: getComputedStyle(document.body).fontFamily,
    loaded: document.fonts.check('16px "Fira Code"'),
  }))
  expect(fira.bodyFont).toContain('Fira Code')
  expect(fira.loaded).toBe(true)

  await context.close()
})
