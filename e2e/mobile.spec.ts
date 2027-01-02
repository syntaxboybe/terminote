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
    localStorage.setItem('terminote.folders.v1', JSON.stringify([
      'Work',
      'Work/TRADING-ERP',
      'Work/TRADING-ERP/REVISIONS',
      'Work/CORE-HRM',
      'Work/CORE-HRM/lgu-manticao',
    ]))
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

    // Mobile starts on [folders] menu with focused TUI pane frame
    await expect(page.locator('.m-pane-frame.pane-focused .m-pane-frame-label')).toHaveText('[folders]')
    await expect(nav.getByRole('button', { name: '[folders]' })).toHaveAttribute('aria-current', 'page')
    await nav.getByRole('button', { name: '[notes]' }).click()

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

    // Open delete confirmation modal via editor [more] -> [move to trash] and verify keyboard <kbd> hints are hidden on mobile
    await page.getByText('Second note').click()
    await page.getByRole('button', { name: 'More note actions' }).click()
    await page.getByRole('button', { name: '[move to trash]' }).click()
    const confirmDialog = page.getByRole('dialog', { name: 'Move note to Trash?' })
    await expect(confirmDialog).toBeVisible()
    for (const kbd of await confirmDialog.locator('.modal-actions kbd').all()) {
      await expect(kbd).toBeHidden()
    }
    await confirmDialog.getByRole('button', { name: /cancel/i }).click()
    await expect(confirmDialog).toHaveCount(0)
    await page.getByRole('button', { name: 'Back to Work' }).click()
    await expect(nav).toBeVisible()

    // Board view with 4 status tabs
    await page.getByRole('button', { name: 'Board view' }).click()
    await expect(page.getByRole('tablist', { name: 'Board status columns' })).toBeVisible()
    await page.getByRole('button', { name: 'List view' }).click()

    // Folders & Tags tabs (including aligned SVG tree connectors)
    await nav.getByRole('button', { name: '[folders]' }).click()
    await expect(page.locator('[data-folder-name="Work"]')).toBeVisible()
    await expect(page.locator('[data-folder-name="Work/TRADING-ERP/REVISIONS"]')).toBeVisible()
    const treeGeometry = await page.evaluate(() => {
      const workRow = document.querySelector('[data-folder-name="Work"]')?.closest('.m-folder-row')
      const erpRow = document.querySelector('[data-folder-name="Work/TRADING-ERP"]')?.closest('.m-folder-row')
      const revRow = document.querySelector('[data-folder-name="Work/TRADING-ERP/REVISIONS"]')?.closest('.m-folder-row')
      const workStem = workRow?.querySelector<SVGSVGElement>('.m-folder-tree-parent-stem')?.getBoundingClientRect()
      const erpSeg0 = erpRow?.querySelectorAll<SVGSVGElement>('.m-folder-tree-segment')[0]?.getBoundingClientRect()
      const erpStem = erpRow?.querySelector<SVGSVGElement>('.m-folder-tree-parent-stem')?.getBoundingClientRect()
      const revSeg1 = revRow?.querySelectorAll<SVGSVGElement>('.m-folder-tree-segment')[1]?.getBoundingClientRect()
      return {
        workStemX: workStem?.left ?? -1,
        erpSeg0X: erpSeg0?.left ?? -2,
        erpStemX: erpStem?.left ?? -1,
        revSeg1X: revSeg1?.left ?? -2,
        workStemBottom: workStem?.bottom ?? -1,
        erpSeg0Top: erpSeg0?.top ?? -2,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }
    })
    expect(Math.abs(treeGeometry.workStemX - treeGeometry.erpSeg0X)).toBeLessThanOrEqual(1)
    expect(Math.abs(treeGeometry.erpStemX - treeGeometry.revSeg1X)).toBeLessThanOrEqual(1)
    expect(Math.abs(treeGeometry.workStemBottom - treeGeometry.erpSeg0Top)).toBeLessThanOrEqual(1)
    expect(treeGeometry.overflow).toBeLessThanOrEqual(1)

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
  await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: '[notes]' }).click()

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

test('mobile markdown preview & slide presentation adapt dynamically across portrait and landscape viewports with zero horizontal overflow', async ({ browser, baseURL }) => {
  const richMarkdown = [
    '# Mobile Architecture Deep Dive',
    '',
    'Inline long endpoint: `https://api.terminote.example.com/v1/workspaces/engineering/architecture/diagrams/super-long-identifier-token`',
    '',
    '- Top level bullet',
    '  - Nested level 1',
    '    - Nested level 2',
    '- [ ] Verify responsive tables',
    '- [x] Verify adaptive slides',
    '',
    '## System Diagram',
    '```text',
    '+------------------------+        HTTP + SSE (:43110)        +------------------------+',
    '|   Terminote Mobile     | <-------------------------------> |    terminote-bridge    |',
    '+------------------------+                                   +------------------------+',
    '```',
    '',
    '## Comparison Matrix',
    '| Component | Protocol | Latency | Mobile Behavior | Notes |',
    '| --- | --- | --- | --- | --- |',
    '| Local Vault | fs.watch | <10ms | Syncs seamlessly across devices | Zero-dependency runtime |',
    '| SlideDeck | Touch + Keys | 0ms | Fluid clamp typography + 2-col grid | Works portrait & landscape |',
  ].join('\n')

  for (const vp of [
    { name: 'portrait-390', width: 390, height: 844, isLandscape: false },
    { name: 'portrait-360', width: 360, height: 800, isLandscape: false },
    { name: 'landscape-844', width: 844, height: 390, isLandscape: true },
  ]) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
    await context.addInitScript((body) => {
      localStorage.setItem('terminote.notes.v1', JSON.stringify([{
        id: 'rich-mobile-1',
        title: 'Mobile Architecture Deep Dive',
        body,
        folder: 'Work',
        tags: ['mobile', 'slides'],
        status: 'active',
        createdAt: 1,
        updatedAt: 2,
      }]))
      localStorage.setItem('terminote.folders.v1', JSON.stringify(['Work']))
    }, richMarkdown)

    const page = await context.newPage()
    await page.goto(baseURL!)
    await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: '[notes]' }).click()

    // Open note in preview mode
    await page.locator('.m-note-title', { hasText: 'Mobile Architecture Deep Dive' }).click()
    await expect(page.locator('.m-preview-body')).toBeVisible()

    // Preview must have zero page-level horizontal overflow and keep code & table within viewport width
    const previewMetrics = await page.evaluate(() => {
      const codeWrap = document.querySelector<HTMLElement>('.md-code-wrap')?.getBoundingClientRect()
      const tableWrap = document.querySelector<HTMLElement>('.md-table-wrap')?.getBoundingClientRect()
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        codeRight: codeWrap?.right ?? 0,
        tableRight: tableWrap?.right ?? 0,
        innerWidth: window.innerWidth,
      }
    })
    expect(previewMetrics.overflow).toBeLessThanOrEqual(1)
    expect(previewMetrics.codeRight).toBeLessThanOrEqual(previewMetrics.innerWidth + 1)
    expect(previewMetrics.tableRight).toBeLessThanOrEqual(previewMetrics.innerWidth + 1)

    // Launch SlideDeck presentation (mobile HUD replaces [fullscreen] with [rotate])
    await page.getByRole('button', { name: 'Present note' }).click()
    const deck = page.getByRole('dialog', { name: 'Presenting: Mobile Architecture Deep Dive' })
    await expect(deck).toBeVisible()
    await expect(deck.getByRole('button', { name: 'Toggle fullscreen' })).toHaveCount(0)
    await expect(deck.getByRole('button', { name: 'Rotate orientation' })).toBeVisible()

    // Check HUD buttons fit viewport & touch target height on portrait
    const hudMetrics = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll<HTMLButtonElement>('.slide-hud-controls button')]
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        minHeight: Math.min(...buttons.map((b) => b.getBoundingClientRect().height)),
        maxRight: Math.max(...buttons.map((b) => b.getBoundingClientRect().right)),
        innerWidth: window.innerWidth,
      }
    })
    expect(hudMetrics.overflow).toBeLessThanOrEqual(1)
    expect(hudMetrics.maxRight).toBeLessThanOrEqual(hudMetrics.innerWidth + 1)
    if (!vp.isLandscape) expect(hudMetrics.minHeight).toBeGreaterThanOrEqual(40)

    // Step to Code slide (Slide 2) & Table slide (Slide 3) -> zero page overflow
    await deck.getByRole('button', { name: 'Next slide' }).click()
    await expect(deck.getByText('02 / 03')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)

    await deck.getByRole('button', { name: 'Next slide' }).click()
    await expect(deck.getByText('03 / 03')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)

    // Open overview grid -> multi-column on 390px+ and jumps cleanly
    await deck.getByRole('button', { name: 'Toggle slide overview' }).click()
    await expect(deck.getByRole('region', { name: 'Slide overview' })).toBeVisible()
    if (vp.width >= 390) {
      const firstRowCount = await page.evaluate(() => {
        const cards = [...document.querySelectorAll<HTMLElement>('.slide-overview-card')]
        const firstTop = cards[0]?.getBoundingClientRect().top ?? 0
        return cards.filter((c) => Math.abs(c.getBoundingClientRect().top - firstTop) <= 4).length
      })
      expect(firstRowCount).toBeGreaterThanOrEqual(2)
    }

    await deck.getByRole('button', { name: 'Exit presentation' }).click()
    await expect(deck).toHaveCount(0)
    await context.close()
  }
})

test('mobile APK: displays in-app update confirmation modal, supports [later] -> topbar [update], and triggers native installer', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await context.addInitScript(() => {
    ;(window as unknown as { __updateCalls?: Array<[string, string]>; TerminoteNative?: { installApkUpdate: (u: string, s: string) => boolean } }).__updateCalls = []
    ;(window as unknown as { TerminoteNative?: { installApkUpdate: (u: string, s: string) => boolean } }).TerminoteNative = {
      installApkUpdate: (url: string, sha: string) => {
        ;(window as unknown as { __updateCalls: Array<[string, string]> }).__updateCalls.push([url, sha])
        return true
      },
    }
  })

  const page = await context.newPage()
  const mockSha = 'c'.repeat(64)
  await page.route('https://syntaxboybe.github.io/terminote/apk-release.json*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        version: '0.1.0-beta.11',
        buildId: '20270102120000',
        apkUrl: 'https://syntaxboybe.github.io/terminote/terminote-android.apk',
        sizeBytes: 245000,
        sha256: mockSha,
      }),
    }),
  )

  await page.goto(baseURL!)

  const dialog = page.getByRole('dialog', { name: 'Update Terminote to v0.1.0-beta.11?' })
  await expect(dialog).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)

  // Dismiss with [later] -> [update] button stays in mobile topbar
  await dialog.getByRole('button', { name: '[later]' }).click()
  await expect(dialog).toHaveCount(0)
  const topBtn = page.getByRole('button', { name: 'Update available' })
  await expect(topBtn).toBeVisible()

  // Reopen & click [update now]
  await topBtn.click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '[update now]' }).click()
  await expect(dialog.getByText(/Downloading update package/i)).toBeVisible()

  const calls = await page.evaluate(() => (window as unknown as { __updateCalls: Array<[string, string]> }).__updateCalls)
  expect(calls).toEqual([['https://syntaxboybe.github.io/terminote/terminote-android.apk', mockSha]])

  await context.close()
})

test('mobile shell (iPhone 390x844): drag & drop reorders notes, files note via folder drop strip, and reorders folders', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await context.addInitScript(() => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([
      { id: 'dn-1', title: 'Alpha note', body: 'First', folder: 'Work', tags: [], status: 'active', createdAt: 1, updatedAt: 300 },
      { id: 'dn-2', title: 'Beta note', body: 'Second', folder: 'Work', tags: [], status: 'active', createdAt: 1, updatedAt: 200 },
    ]))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Work', 'Personal']))
  })
  const page = await context.newPage()
  await page.goto(baseURL!)
  await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: '[notes]' }).click()

  // Drag Beta note via [::] handle above Alpha note
  const betaHandle = page.getByRole('button', { name: 'Drag Beta note' })
  const alphaCard = page.locator('[data-drop-note-id="dn-1"]')
  const handleBox = (await betaHandle.boundingBox())!
  const alphaBox = (await alphaCard.boundingBox())!

  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2)
  await page.mouse.down()
  await expect(page.getByRole('region', { name: 'Drop note into folder' })).toBeVisible()
  await page.mouse.move(alphaBox.x + alphaBox.width / 2, alphaBox.y + 8, { steps: 6 })
  await page.mouse.up()

  const orderAfter = await page.locator('[data-note-id]').evaluateAll((els) => els.map((el) => el.getAttribute('data-note-id')))
  expect(orderAfter).toEqual(['dn-2', 'dn-1'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)

  // Switch to Folders tab and drag Personal before Work
  await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: '[folders]' }).click()
  const personalHandle = page.getByRole('button', { name: 'Drag folder Personal' })
  const workRow = page.locator('[data-drop-folder-row="Work"]')
  const pHandleBox = (await personalHandle.boundingBox())!
  const workBox = (await workRow.boundingBox())!

  await page.mouse.move(pHandleBox.x + pHandleBox.width / 2, pHandleBox.y + pHandleBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(workBox.x + workBox.width / 2, workBox.y + 6, { steps: 6 })
  await page.mouse.up()

  const folderOrder = await page.locator('[data-drop-folder-row]').evaluateAll((els) => els.map((el) => el.getAttribute('data-drop-folder-row')))
  expect(folderOrder).toEqual(['Personal', 'Work'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)

  await context.close()
})
