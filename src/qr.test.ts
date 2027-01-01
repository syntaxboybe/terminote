import { describe, expect, it } from 'vitest'
import { encodeQrMatrix, renderQrSvg } from './qr'

function hasFinderPattern(matrix: boolean[][], top: number, left: number): boolean {
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const onOuterBorder = r === 0 || r === 6 || c === 0 || c === 6
      const onInnerSquare = r >= 2 && r <= 4 && c >= 2 && c <= 4
      const expected = onOuterBorder || onInnerSquare
      if (matrix[top + r]?.[left + c] !== expected) return false
    }
  }
  return true
}

describe('pure-SVG QR code encoder (ISO/IEC 18004, EC-M)', () => {
  it('encodes short strings as Version 1 (21x21) with valid finder, timing, and dark module patterns', () => {
    const qr = encodeQrMatrix('HELLO')
    expect(qr.version).toBe(1)
    expect(qr.size).toBe(21)
    expect(qr.modules).toHaveLength(21)
    expect(qr.modules.every((row) => row.length === 21)).toBe(true)

    // 7x7 finder patterns at top-left, top-right, bottom-left
    expect(hasFinderPattern(qr.modules, 0, 0)).toBe(true)
    expect(hasFinderPattern(qr.modules, 0, 14)).toBe(true)
    expect(hasFinderPattern(qr.modules, 14, 0)).toBe(true)

    // Timing patterns on row 6 and col 6 between finders
    for (let i = 8; i <= 12; i++) {
      expect(qr.modules[6][i]).toBe(i % 2 === 0)
      expect(qr.modules[i][6]).toBe(i % 2 === 0)
    }

    // Fixed dark module at (4*version + 9, 8)
    expect(qr.modules[13][8]).toBe(true)
  })

  it('auto-selects higher versions for GitHub Release APK URLs (V6) and long URLs (V7+ with version info)', () => {
    const apkUrl = 'https://github.com/syntaxboybe/terminote/releases/latest/download/terminote-android.apk'
    const qrApk = encodeQrMatrix(apkUrl)
    expect(qrApk.version).toBe(6)
    expect(qrApk.size).toBe(41)
    expect(hasFinderPattern(qrApk.modules, 0, 0)).toBe(true)
    expect(hasFinderPattern(qrApk.modules, 0, 34)).toBe(true)
    expect(hasFinderPattern(qrApk.modules, 34, 0)).toBe(true)
    expect(qrApk.modules[4 * qrApk.version + 9][8]).toBe(true)

    // 115-byte URL selects Version 7 (45x45) and encodes 18-bit version info
    const longUrl = `${apkUrl}?v=0.1.0-beta.8&platform=android`
    const qrLong = encodeQrMatrix(longUrl)
    expect(qrLong.version).toBe(7)
    expect(qrLong.size).toBe(45)
    expect(qrLong.modules[4 * qrLong.version + 9][8]).toBe(true)
  })

  it('produces deterministic output and throws on empty or oversized (>213 byte) payloads', () => {
    const a = encodeQrMatrix('https://syntaxboybe.github.io/terminote/download.html')
    const b = encodeQrMatrix('https://syntaxboybe.github.io/terminote/download.html')
    expect(a.modules).toEqual(b.modules)

    expect(() => encodeQrMatrix('')).toThrow()
    expect(() => encodeQrMatrix('a'.repeat(214))).toThrow()
  })

  it('renders crisp SVG with 4-module quiet zone and dark module paths', () => {
    const svg = renderQrSvg('https://syntaxboybe.github.io/terminote/download.html', { label: 'Scan to download Terminote APK' })
    expect(svg).toContain('<svg ')
    expect(svg).toContain('aria-label="Scan to download Terminote APK"')
    expect(svg).toContain('viewBox="0 0 41 41"') // V4 (33) + 2*4 quiet zone = 41
    expect(svg).toContain('<path ')
  })
})
