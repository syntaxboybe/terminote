/**
 * Zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction Level M, Versions 1–10).
 * Supports payloads up to 213 UTF-8 bytes and renders crisp high-contrast SVG markup.
 */

type EcBlockGroup = readonly [count: number, dataCodewords: number]

type VersionSpec = {
  readonly version: number
  readonly maxBytes: number
  readonly ecPerBlock: number
  readonly groups: readonly EcBlockGroup[]
  readonly alignment: readonly number[]
}

const VERSION_SPECS: readonly VersionSpec[] = [
  { version: 1, maxBytes: 14, ecPerBlock: 10, groups: [[1, 16]], alignment: [] },
  { version: 2, maxBytes: 26, ecPerBlock: 16, groups: [[1, 28]], alignment: [6, 18] },
  { version: 3, maxBytes: 42, ecPerBlock: 26, groups: [[1, 44]], alignment: [6, 22] },
  { version: 4, maxBytes: 62, ecPerBlock: 18, groups: [[2, 32]], alignment: [6, 26] },
  { version: 5, maxBytes: 84, ecPerBlock: 24, groups: [[2, 43]], alignment: [6, 30] },
  { version: 6, maxBytes: 106, ecPerBlock: 16, groups: [[4, 27]], alignment: [6, 34] },
  { version: 7, maxBytes: 122, ecPerBlock: 18, groups: [[4, 31]], alignment: [6, 22, 38] },
  { version: 8, maxBytes: 152, ecPerBlock: 22, groups: [[2, 38], [2, 39]], alignment: [6, 24, 42] },
  { version: 9, maxBytes: 180, ecPerBlock: 22, groups: [[3, 36], [2, 37]], alignment: [6, 26, 46] },
  { version: 10, maxBytes: 213, ecPerBlock: 26, groups: [[4, 43], [1, 44]], alignment: [6, 28, 50] },
]

export type QrMatrix = {
  readonly version: number
  readonly size: number
  readonly mask: number
  readonly modules: boolean[][]
}

export type RenderQrSvgOptions = {
  readonly quietZone?: number
  readonly label?: string
  readonly darkColor?: string
  readonly lightColor?: string
}

function gfMul(a: number, b: number): number {
  let result = 0
  let x = a
  let y = b
  for (let i = 0; i < 8; i++) {
    if ((y & 1) !== 0) result ^= x
    const carry = (x & 0x80) !== 0
    x = (x << 1) & 0xff
    if (carry) x ^= 0x1d
    y >>>= 1
  }
  return result
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1])
  let root = 1
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1)
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], root)
    }
    poly = next
    root = gfMul(root, 2)
  }
  return poly
}

function rsComputeRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount)
  const remainder = new Uint8Array(ecCount)
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ remainder[0]
    remainder.copyWithin(0, 1)
    remainder[ecCount - 1] = 0
    for (let j = 0; j < ecCount; j++) {
      remainder[j] ^= gfMul(gen[j + 1], factor)
    }
  }
  return remainder
}

function pushBits(bits: number[], value: number, bitLength: number): void {
  for (let i = bitLength - 1; i >= 0; i--) {
    bits.push((value >>> i) & 1)
  }
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const totalDataCodewords = spec.groups.reduce((sum, [count, cw]) => sum + count * cw, 0)
  const totalDataBits = totalDataCodewords * 8
  const bits: number[] = []

  // Byte mode indicator (0100) + character count (8 bits for V1-V9, 16 bits for V10+)
  pushBits(bits, 0b0100, 4)
  pushBits(bits, bytes.length, spec.version <= 9 ? 8 : 16)
  for (const byte of bytes) pushBits(bits, byte, 8)

  // Terminator (up to 4 zero bits)
  const terminatorLen = Math.min(4, totalDataBits - bits.length)
  for (let i = 0; i < terminatorLen; i++) bits.push(0)

  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0)

  const codewords = new Uint8Array(totalDataCodewords)
  let cwIndex = 0
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i + b]
    codewords[cwIndex++] = val
  }

  // Alternating pad bytes 0xEC, 0x11
  let padToggle = 0
  while (cwIndex < totalDataCodewords) {
    codewords[cwIndex++] = padToggle === 0 ? 0xec : 0x11
    padToggle ^= 1
  }
  return codewords
}

function interleaveBlocks(dataCodewords: Uint8Array, spec: VersionSpec): Uint8Array {
  const dataBlocks: Uint8Array[] = []
  const ecBlocks: Uint8Array[] = []
  let offset = 0
  let maxDataLen = 0

  for (const [count, cwLen] of spec.groups) {
    for (let i = 0; i < count; i++) {
      const slice = dataCodewords.subarray(offset, offset + cwLen)
      offset += cwLen
      dataBlocks.push(slice)
      ecBlocks.push(rsComputeRemainder(slice, spec.ecPerBlock))
      if (cwLen > maxDataLen) maxDataLen = cwLen
    }
  }

  const totalLen = dataCodewords.length + ecBlocks.length * spec.ecPerBlock
  const result = new Uint8Array(totalLen)
  let out = 0

  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) result[out++] = block[i]
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const block of ecBlocks) {
      result[out++] = block[i]
    }
  }
  return result
}

function computeFormatBits(mask: number): number {
  // EC Level M = 0b00, followed by 3-bit mask ID
  const data = mask & 0b111
  let rem = data << 10
  for (let i = 4; i >= 0; i--) {
    if ((rem & (1 << (i + 10))) !== 0) rem ^= 0x537 << i
  }
  return ((data << 10) | rem) ^ 0x5412
}

function computeVersionBits(version: number): number {
  let rem = version << 12
  for (let i = 5; i >= 0; i--) {
    if ((rem & (1 << (i + 12))) !== 0) rem ^= 0x1f25 << i
  }
  return (version << 12) | rem
}

function maskCondition(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0: return (row + col) % 2 === 0
    case 1: return row % 2 === 0
    case 2: return col % 3 === 0
    case 3: return (row + col) % 3 === 0
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0
    case 5: return ((row * col) % 2) + ((row * col) % 3) === 0
    case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0
    default: return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0
  }
}

function buildFunctionGrid(spec: VersionSpec): { modules: boolean[][]; isFunction: boolean[][] } {
  const size = 21 + 4 * (spec.version - 1)
  const modules = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
  const isFunction = Array.from({ length: size }, () => Array<boolean>(size).fill(false))

  const setFunction = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return
    modules[r][c] = dark
    isFunction[r][c] = true
  }

  // Finder patterns + 1-module separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr
        const c = left + dc
        if (r < 0 || r >= size || c < 0 || c >= size) continue
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4
        setFunction(r, c, inOuter && (onBorder || inCenter))
      }
    }
  }
  drawFinder(0, 0)
  drawFinder(0, size - 7)
  drawFinder(size - 7, 0)

  // Alignment patterns (V2+)
  const coords = spec.alignment
  for (let i = 0; i < coords.length; i++) {
    for (let j = 0; j < coords.length; j++) {
      const isTopLeft = i === 0 && j === 0
      const isTopRight = i === 0 && j === coords.length - 1
      const isBottomLeft = i === coords.length - 1 && j === 0
      if (isTopLeft || isTopRight || isBottomLeft) continue
      const cr = coords[i]
      const cc = coords[j]
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc))
          setFunction(cr + dr, cc + dc, dist !== 1)
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0
    if (!isFunction[6][i]) setFunction(6, i, dark)
    if (!isFunction[i][6]) setFunction(i, 6, dark)
  }

  // Reserve format info cells + fixed dark module
  for (let i = 0; i <= 8; i++) {
    if (!isFunction[8][i]) setFunction(8, i, false)
    if (!isFunction[i][8]) setFunction(i, 8, false)
  }
  for (let i = size - 8; i < size; i++) {
    if (!isFunction[8][i]) setFunction(8, i, false)
    if (!isFunction[i][8]) setFunction(i, 8, false)
  }
  setFunction(size - 8, 8, true)

  // Version info blocks (V7+)
  if (spec.version >= 7) {
    const bits = computeVersionBits(spec.version)
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) !== 0
      const a = Math.floor(i / 3)
      const b = size - 11 + (i % 3)
      setFunction(a, b, dark)
      setFunction(b, a, dark)
    }
  }

  return { modules, isFunction }
}

function drawFormatBits(modules: boolean[][], mask: number): void {
  const size = modules.length
  const bits = computeFormatBits(mask)
  const bit = (idx: number) => ((bits >>> idx) & 1) !== 0

  // Around top-left finder (bits 0..14)
  for (let i = 0; i <= 5; i++) modules[i][8] = bit(i)
  modules[7][8] = bit(6)
  modules[8][8] = bit(7)
  modules[8][7] = bit(8)
  for (let i = 9; i < 15; i++) modules[8][14 - i] = bit(i)

  // Split across top-right (bits 0..7) and bottom-left (bits 8..14)
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = bit(i)
  for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = bit(i)
  modules[size - 8][8] = true
}

function placeDataCodewords(modules: boolean[][], isFunction: boolean[][], codewords: Uint8Array): void {
  const size = modules.length
  let bitIndex = 0
  const totalBits = codewords.length * 8

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    const upward = ((right + 1) & 2) === 0
    for (let vert = 0; vert < size; vert++) {
      const row = upward ? size - 1 - vert : vert
      for (let j = 0; j < 2; j++) {
        const col = right - j
        if (isFunction[row][col]) continue
        let dark = false
        if (bitIndex < totalBits) {
          dark = ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) !== 0
          bitIndex++
        }
        modules[row][col] = dark
      }
    }
  }
}

function scorePenalty(modules: boolean[][]): number {
  const size = modules.length
  let penalty = 0

  // Rule 1: Adjacent runs of 5+ same-color modules (horizontal & vertical)
  const scoreLine = (getter: (i: number) => boolean) => {
    let runColor = getter(0)
    let runLen = 1
    for (let i = 1; i < size; i++) {
      const c = getter(i)
      if (c === runColor) {
        runLen++
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5)
        runColor = c
        runLen = 1
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5)
  }

  for (let i = 0; i < size; i++) {
    scoreLine((c) => modules[i][c])
    scoreLine((r) => modules[r][i])
  }

  // Rule 2: 2x2 solid blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r][c]
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        penalty += 3
      }
    }
  }

  // Rule 3: Finder-like 1:1:3:1:1 patterns with 4 light modules on either side
  const isFinderLike = (getter: (i: number) => boolean) => {
    for (let i = 0; i <= size - 11; i++) {
      const p1 = getter(i) && !getter(i + 1) && getter(i + 2) && getter(i + 3) && getter(i + 4) && !getter(i + 5) && getter(i + 6)
        && !getter(i + 7) && !getter(i + 8) && !getter(i + 9) && !getter(i + 10)
      const p2 = !getter(i) && !getter(i + 1) && !getter(i + 2) && !getter(i + 3)
        && getter(i + 4) && !getter(i + 5) && getter(i + 6) && getter(i + 7) && getter(i + 8) && !getter(i + 9) && getter(i + 10)
      if (p1 || p2) penalty += 40
    }
  }
  for (let i = 0; i < size; i++) {
    isFinderLike((c) => modules[i][c])
    isFinderLike((r) => modules[r][i])
  }

  // Rule 4: Dark/light balance deviation from 50%
  let darkCount = 0
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) darkCount++
    }
  }
  const total = size * size
  const deviation = Math.abs(darkCount * 20 - total * 10)
  penalty += Math.floor(deviation / total) * 10

  return penalty
}

export function encodeQrMatrix(text: string): QrMatrix {
  if (!text) throw new Error('QR payload cannot be empty')
  const bytes = new TextEncoder().encode(text)
  const spec = VERSION_SPECS.find((item) => bytes.length <= item.maxBytes)
  if (!spec) {
    throw new Error(`QR payload exceeds maximum capacity of 213 bytes (received ${bytes.length})`)
  }

  const dataCodewords = encodeDataCodewords(bytes, spec)
  const finalCodewords = interleaveBlocks(dataCodewords, spec)
  const { modules: baseModules, isFunction } = buildFunctionGrid(spec)
  placeDataCodewords(baseModules, isFunction, finalCodewords)

  const size = baseModules.length
  let bestMask = 0
  let bestScore = Number.POSITIVE_INFINITY
  let bestModules = baseModules

  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseModules.map((row, r) =>
      row.map((val, c) => (isFunction[r][c] ? val : maskCondition(mask, r, c) ? !val : val)),
    )
    drawFormatBits(candidate, mask)
    const score = scorePenalty(candidate)
    if (score < bestScore) {
      bestScore = score
      bestMask = mask
      bestModules = candidate
    }
  }

  return { version: spec.version, size, mask: bestMask, modules: bestModules }
}

export function buildQrPathData(qr: QrMatrix, quietZone = 4): string {
  const parts: string[] = []
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r][c]) {
        parts.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`)
      }
    }
  }
  return parts.join('')
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function renderQrSvg(text: string, options: RenderQrSvgOptions = {}): string {
  const quietZone = options.quietZone ?? 4
  const darkColor = options.darkColor ?? '#090d0b'
  const lightColor = options.lightColor ?? '#ffffff'
  const label = options.label ?? 'QR code'
  const qr = encodeQrMatrix(text)
  const viewSize = qr.size + quietZone * 2
  const pathData = buildQrPathData(qr, quietZone)
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" role="img" aria-label="${escapeAttr(label)}" shape-rendering="crispEdges">`,
    `<rect width="${viewSize}" height="${viewSize}" fill="${escapeAttr(lightColor)}"/>`,
    `<path d="${pathData}" fill="${escapeAttr(darkColor)}"/>`,
    '</svg>',
  ].join('')
}
