import { expect, test } from '@playwright/test'

for (const vp of [
  { name: 'Desktop 1280x800', width: 1280, height: 800 },
  { name: 'Mobile 390x844', width: 390, height: 844 },
  { name: 'Mobile 360x800', width: 360, height: 800 },
]) {
  test(`APK download page (${vp.name}) renders download CTA, scannable QR SVG, mode toggle, and zero horizontal overflow`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
    const page = await context.newPage()
    // Block external GitHub API calls in E2E so test is deterministic & offline-safe
    await page.route('https://api.github.com/**', (route) => route.abort())
    await page.goto(`${baseURL}/download/`)

    await expect(page.getByRole('heading', { name: 'Terminote for Android' })).toBeVisible()
    const dlLink = page.getByRole('link', { name: /\[download apk/i })
    await expect(dlLink).toBeVisible()
    await expect(dlLink).toHaveAttribute('href', /terminote-android\.apk$/)

    // Crisp QR SVG rendered with real path data
    const qrSvg = page.locator('.dl-qr-svg')
    await expect(qrSvg).toBeVisible()
    const qrPathLen = await qrSvg.locator('path').evaluate((el) => (el.getAttribute('d') || '').length)
    expect(qrPathLen).toBeGreaterThan(200)

    // Toggle QR target between [download page] (default) and [direct apk]
    await expect(page.locator('.dl-qr-url-box code')).toContainText('/download/')
    await expect(page.locator('.dl-qr-url-box code')).not.toContainText('.html')
    await page.getByRole('tab', { name: '[direct apk]' }).click()
    await expect(page.locator('.dl-qr-url-box code')).toContainText('terminote-android.apk')

    // Dynamic palette switching updates page theme class and computed background color
    const initialBg = await page.locator('.dl-page').evaluate((el) => getComputedStyle(el).backgroundColor)
    await page.getByRole('button', { name: 'Color palette' }).click()
    await page.getByRole('menuitemradio', { name: /\[nord\]/i }).click()
    await expect(page.locator('.dl-page')).toHaveClass(/theme-nord/)
    const nordBg = await page.locator('.dl-page').evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(nordBg).not.toBe(initialBg)

    // Zero horizontal overflow
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(1)

    await context.close()
  })
}

test('legacy /download.html redirects cleanly to extensionless /download/', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await page.route('https://api.github.com/**', (route) => route.abort())
  await page.goto(`${baseURL}/download.html`)
  await expect(page).toHaveURL(/\/download\/$/)
  await expect(page.getByRole('heading', { name: 'Terminote for Android' })).toBeVisible()
  await context.close()
})
