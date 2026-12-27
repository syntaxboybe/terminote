import { expect, test } from '@playwright/test'

const seedNotes = [
  {
    id: 'mobile-note-1',
    title: 'Untitled note',
    body: 'First mobile note body',
    folder: 'Work',
    tags: ['work', 'idea'],
    status: 'active',
    createdAt: 1,
    updatedAt: 2,
  },
  {
    id: 'mobile-note-2',
    title: 'Second note',
    body: 'Second mobile note body',
    folder: 'Work',
    tags: ['notes'],
    status: 'in-progress',
    createdAt: 1,
    updatedAt: 1,
  },
]

async function seedMobile(context: import('@playwright/test').BrowserContext) {
  await context.addInitScript((notes) => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(notes))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Work']))
  }, seedNotes)
}

for (const viewport of [
  { name: 'iPhone 390x844', width: 390, height: 844 },
  { name: 'Android 360x800', width: 360, height: 800 },
]) {
  test(`mobile layout (${viewport.name}): stacked panes, topbar, toolbars, dropdown clamping, and drawer work cleanly`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
    await seedMobile(context)
    const page = await context.newPage()
    await page.goto(baseURL!)

    // #15: [notes] pane and [editor] pane stack vertically with zero overlap
    const listFrame = page.locator('.pane-frame-list')
    const editorFrame = page.locator('.pane-frame-editor').first()
    await expect(listFrame).toBeVisible()
    await expect(editorFrame).toBeVisible()

    const listBox = await listFrame.boundingBox()
    const editorBox = await editorFrame.boundingBox()
    expect(listBox).not.toBeNull()
    expect(editorBox).not.toBeNull()
    expect(listBox!.height).toBeGreaterThanOrEqual(150)
    expect(editorBox!.height).toBeGreaterThanOrEqual(300)
    expect(listBox!.y + listBox!.height).toBeLessThanOrEqual(editorBox!.y + 1)

    // #17: Zero unintended horizontal page overflow
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(1)

    // #14: Search bar has usable width on its own row and [ctrl k] desktop hint is hidden
    const searchBox = await page.locator('.search').boundingBox()
    expect(searchBox).not.toBeNull()
    expect(searchBox!.width).toBeGreaterThanOrEqual(viewport.width - 30)
    await expect(page.locator('.search kbd')).toBeHidden()

    // #16: Desktop [shift s] hint is hidden and inputs use >= 16px font size to avoid iOS zoom
    await expect(page.locator('.status-keybind')).toBeHidden()
    const inputFontSizes = await page.evaluate(() => {
      const selectors = ['.search input', '.tag-row input', '.body-input']
      return selectors.map((sel) => Number.parseFloat(getComputedStyle(document.querySelector(sel)!).fontSize))
    })
    for (const size of inputFontSizes) {
      expect(size).toBeGreaterThanOrEqual(16)
    }

    // #19: Solo editor [x] close button hidden on mobile, touch targets >= 36px, dropdowns clamped in viewport
    await expect(page.locator('.pane-frame-close')).toBeHidden()
    const newBtnBox = await page.locator('.top-actions [aria-label="New note"]').boundingBox()
    expect(newBtnBox!.height).toBeGreaterThanOrEqual(36)

    for (const [triggerName, menuSelector] of [
      ['Choose theme', '.theme-menu'],
      ['Choose font', '.font-menu'],
      ['Import and export', '.backup-menu'],
    ] as const) {
      await page.getByRole('button', { name: triggerName }).click()
      const menu = page.locator(menuSelector)
      await expect(menu).toBeVisible()
      const box = await menu.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1)
      await page.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
    }

    // #18 & #14: Sidebar drawer opens, exposes [reset layout] & [shortcuts], and dismisses via backdrop tap
    await page.getByRole('button', { name: 'Toggle navigation' }).click()
    const sidebarFrame = page.locator('.pane-frame-sidebar')
    await expect(sidebarFrame).toHaveClass(/open/)
    const backdrop = page.locator('.mobile-nav-backdrop')
    await expect(backdrop).toBeVisible()

    await expect(page.getByRole('button', { name: 'Reset workspace layout' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open keyboard shortcuts' })).toBeVisible()

    // Tap backdrop on the right side outside the drawer -> closes drawer
    await backdrop.click({ position: { x: viewport.width - 12, y: Math.round(viewport.height / 2) } })
    await expect(sidebarFrame).not.toHaveClass(/open/)
    await expect(backdrop).toHaveCount(0)

    // Reopen drawer and open Keyboard shortcuts modal via drawer action
    await page.getByRole('button', { name: 'Toggle navigation' }).click()
    await page.getByRole('button', { name: 'Open keyboard shortcuts' }).click()
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toHaveCount(0)

    await context.close()
  })
}

test('mobile layout (iPhone 390x844): multiple split editor panes stack cleanly without overlapping', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await context.addInitScript((notes) => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(notes))
    localStorage.setItem('terminote.panes.v1', JSON.stringify({
      type: 'split',
      id: 'split-root',
      direction: 'row',
      ratio: 0.18,
      first: { type: 'leaf', id: 'pane-sidebar', kind: 'sidebar' },
      second: {
        type: 'split',
        id: 'split-main',
        direction: 'row',
        ratio: 0.34,
        first: { type: 'leaf', id: 'pane-list', kind: 'list' },
        second: {
          type: 'split',
          id: 'split-editors',
          direction: 'column',
          ratio: 0.5,
          first: { type: 'leaf', id: 'pane-ed-1', kind: 'editor', noteId: 'mobile-note-1' },
          second: { type: 'leaf', id: 'pane-ed-2', kind: 'editor', noteId: 'mobile-note-2' },
        },
      },
    }))
  }, seedNotes)

  const page = await context.newPage()
  await page.goto(baseURL!)

  const listBox = (await page.locator('.pane-frame-list').boundingBox())!
  const editor1Box = (await page.locator('.pane-frame-editor').nth(0).boundingBox())!
  const editor2Box = (await page.locator('.pane-frame-editor').nth(1).boundingBox())!

  expect(listBox.y + listBox.height).toBeLessThanOrEqual(editor1Box.y + 1)
  expect(editor1Box.y + editor1Box.height).toBeLessThanOrEqual(editor2Box.y + 1)

  // Multiple split editors keep [x] close buttons visible so extra panes can be dismissed
  await expect(page.locator('.pane-frame-close')).toHaveCount(2)
  await expect(page.locator('.pane-frame-close').first()).toBeVisible()

  await context.close()
})
