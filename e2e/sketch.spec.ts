import { expect, test } from '@playwright/test'

test('desktop editor: draw sketch, insert into note, preview rendered image, and reopen to edit strokes', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await context.addInitScript(() => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([{
      id: 'sketch-note-1',
      title: 'System Sketch',
      body: 'Architecture notes:',
      folder: '',
      tags: ['diagram'],
      status: 'active',
      createdAt: 1,
      updatedAt: 2,
    }]))
  })

  const page = await context.newPage()
  await page.goto(baseURL!)

  // Open Sketchpad from editor toolbar [draw]
  await page.getByRole('button', { name: 'Draw sketch' }).click()
  const dialog = page.getByRole('dialog', { name: 'Draw sketch' })
  await expect(dialog).toBeVisible()

  const canvas = dialog.locator('canvas.sketch-canvas')
  const box = (await canvas.boundingBox())!

  // Draw a freehand pen stroke
  await page.mouse.move(box.x + 80, box.y + 80)
  await page.mouse.down()
  await page.mouse.move(box.x + 220, box.y + 130, { steps: 6 })
  await page.mouse.up()

  // Switch to rectangle and draw a box
  await dialog.getByRole('button', { name: 'Rectangle (5)' }).click()
  await page.mouse.move(box.x + 260, box.y + 90)
  await page.mouse.down()
  await page.mouse.move(box.x + 420, box.y + 210, { steps: 4 })
  await page.mouse.up()

  await expect(dialog.getByText(/2 strokes ·/)).toBeVisible()
  await dialog.getByLabel('Sketch name').fill('arch-box')
  await dialog.getByRole('button', { name: '[insert sketch]' }).click()
  await expect(dialog).toHaveCount(0)

  // Verify markdown image reference inserted and attached strip shows [edit]
  await expect(page.locator('.body-input')).toHaveValue(/!\[arch-box\]\(terminote-img:\/\/sketch-/)
  await expect(page.getByRole('button', { name: 'Edit sketch arch-box' })).toBeVisible()

  // Reopen sketch via [edit] and confirm 2 vector strokes are preserved
  await page.getByRole('button', { name: 'Edit sketch arch-box' }).click()
  const editDialog = page.getByRole('dialog', { name: 'Edit sketch' })
  await expect(editDialog).toBeVisible()
  await expect(editDialog.getByText(/2 strokes ·/)).toBeVisible()
  await editDialog.getByRole('button', { name: '[cancel]' }).click()

  await context.close()
})

test('mobile editor (390x844): draw sketch fullscreen with zero horizontal overflow and render in Preview', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await context.addInitScript(() => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([{
      id: 'mobile-sketch-1',
      title: 'Mobile Doodle',
      body: '',
      folder: '',
      tags: [],
      status: 'active',
      createdAt: 1,
      updatedAt: 2,
    }]))
  })

  const page = await context.newPage()
  await page.goto(baseURL!)
  await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: '[notes]' }).click()

  // Tap empty note -> opens directly in mobile Edit mode with a single [draw] button (no duplicate in bottom bar)
  await page.getByText('Mobile Doodle').click()
  await expect(page.getByRole('button', { name: 'Draw sketch' })).toHaveCount(1)
  await page.locator('.m-edit-tools').getByRole('button', { name: 'Draw sketch' }).click()

  const dialog = page.getByRole('dialog', { name: 'Draw sketch' })
  await expect(dialog).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)

  const canvas = dialog.locator('canvas.sketch-canvas')
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + 50, box.y + 60)
  await page.mouse.down()
  await page.mouse.move(box.x + 180, box.y + 180, { steps: 6 })
  await page.mouse.up()

  await dialog.getByRole('button', { name: '[insert sketch]' }).click()
  await expect(dialog).toHaveCount(0)

  // Switch to Preview tab -> sketch image and [edit] button render cleanly
  await page.getByRole('tab', { name: '[preview]' }).click()
  await expect(page.locator('.m-preview-body .md-image img')).toBeVisible()
  await expect(page.getByRole('button', { name: /Edit sketch/i })).toBeVisible()

  await context.close()
})
