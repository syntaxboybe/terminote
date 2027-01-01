import { expect, test } from '@playwright/test'

const seedNotes = [
  {
    id: 'mobile-note-1',
    title: 'Mobile roadmap',
    body: '## Launch checklist\n- [x] Sketch wireframes\n- [ ] Build note editor\n\n```bash\nnpm run dev\n```',
    folder: 'Work',
    tags: ['mobile', 'work'],
    status: 'in-progress',
    pinned: true,
    createdAt: 1,
    updatedAt: 2,
  },
  {
    id: 'mobile-note-2',
    title: 'Second note',
    body: 'Second mobile note body',
    folder: 'Work',
    tags: ['notes'],
    status: 'active',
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
  test(`mobile shell (${viewport.name}): bottom nav, PINNED cards, fullscreen editor, Markdown bar, board, folders, tags, and settings sheet`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
    await seedMobile(context)
    const page = await context.newPage()
    await page.goto(baseURL!)

    // Zero horizontal overflow
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(1)

    // Bottom navigation with >= 44px touch targets
    const nav = page.getByRole('navigation', { name: 'Mobile navigation' })
    await expect(nav).toBeVisible()
    const navHeights = await nav.locator('button:not(.m-nav-new)').evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height),
    )
    for (const h of navHeights) expect(h).toBeGreaterThanOrEqual(44)

    // PINNED & RECENT groups + search >= 16px
    await expect(page.getByText('PINNED')).toBeVisible()
    await expect(page.getByText('RECENT')).toBeVisible()
    const searchFontSize = await page.locator('.m-search input').evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))
    expect(searchFontSize).toBeGreaterThanOrEqual(16)

    // Tap pinned note -> fullscreen Editor opens in Preview mode with interactive checkbox
    await page.getByText('Mobile roadmap').click()
    await expect(nav).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Back to Work' })).toBeVisible()

    const checkbox = page.getByRole('checkbox', { name: 'Check Build note editor' })
    await checkbox.click()
    await expect(page.getByRole('checkbox', { name: 'Uncheck Build note editor' })).toBeVisible()

    // Switch to [edit] -> >= 16px body input + sticky Markdown quick-insert toolbar
    await page.getByRole('tab', { name: '[edit]' }).click()
    const bodyFontSize = await page.locator('.m-body-input').evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))
    expect(bodyFontSize).toBeGreaterThanOrEqual(16)
    await expect(page.getByRole('toolbar', { name: 'Markdown formatting' })).toBeVisible()

    // Back to Notes list
    await page.getByRole('button', { name: 'Back to Work' }).click()
    await expect(nav).toBeVisible()

    // Board view with 4 status tabs
    await page.getByRole('button', { name: 'Board view' }).click()
    await expect(page.getByRole('tablist', { name: 'Board status columns' })).toBeVisible()
    await page.getByRole('button', { name: 'List view' }).click()

    // Folders & Tags tabs
    await nav.getByRole('button', { name: '[folders]' }).click()
    await expect(page.locator('[data-folder-name="Work"]')).toBeVisible()
    await nav.getByRole('button', { name: '[tags]' }).click()
    await expect(page.getByText('#mobile')).toBeVisible()

    // Settings bottom sheet -> Sync & agent bridge modal (flat, zero box-shadow)
    await page.getByRole('button', { name: 'Workspace settings' }).click()
    const sheet = page.getByRole('dialog', { name: 'Workspace settings' })
    await expect(sheet).toBeVisible()
    const sheetShadow = await sheet.evaluate((el) => getComputedStyle(el).boxShadow)
    expect(sheetShadow).toBe('none')
    await sheet.getByRole('button', { name: /sync & agent bridge/i }).click()
    await expect(page.getByRole('dialog', { name: 'Sync & Agent Bridge' })).toBeVisible()
    await page.keyboard.press('Escape')

    await context.close()
  })
}

test('mobile shell (iPhone 390x844): long note body expands fully in fullscreen editor without cropping', async ({ browser, baseURL }) => {
  const longBody = Array.from(
    { length: 24 },
    (_, i) => `- [x] Item ${i + 1}: Arrange the Employees Directory alphabetically by family name.`,
  ).join('\n')
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await context.addInitScript((body) => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([{
      id: 'mobile-long-1',
      title: 'LGU MANTICAO PROPOSED ENHANCEMENTS',
      body,
      folder: '',
      tags: ['enhancement'],
      status: 'in-progress',
      createdAt: 1,
      updatedAt: 2,
    }]))
  }, longBody)

  const page = await context.newPage()
  await page.goto(baseURL!)

  // Open note and switch to Edit tab
  await page.getByText('LGU MANTICAO PROPOSED ENHANCEMENTS').click()
  await page.getByRole('tab', { name: '[edit]' }).click()

  const bodyMetrics = await page.locator('.m-body-input').evaluate((el) => ({
    clientHeight: el.clientHeight,
    scrollHeight: el.scrollHeight,
  }))
  expect(bodyMetrics.clientHeight).toBeGreaterThanOrEqual(400)
  expect(bodyMetrics.clientHeight).toBeGreaterThanOrEqual(bodyMetrics.scrollHeight - 2)

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)

  await context.close()
})
