/**
 * Renders a demo's screen to a PNG-ish PPM, with real colors and braille/block shapes.
 * `node scripts/preview.ts fractal out.ppm` then `magick out.ppm out.png`.
 * Not part of `npm run check`.
 */
import { writeFileSync } from "node:fs"
import { createTestApp, type TestCell } from "tui"
import { demos } from "../demos/registry.ts"

process.env.TUI_DEMO_OFFLINE ??= "1"

const filter = process.argv[2] ?? "fractal"
const out = process.argv[3] ?? "preview.ppm"
const columns = Number(process.env.SNAP_COLUMNS ?? 100)
const rows = Number(process.env.SNAP_ROWS ?? 30)
const scaleX = 6
const scaleY = 12

type Rgb = [number, number, number]

const ANSI: Rgb[] = [
  [0, 0, 0], [170, 0, 0], [0, 170, 0], [170, 85, 0], [0, 0, 170], [170, 0, 170], [0, 170, 170], [170, 170, 170],
  [85, 85, 85], [255, 85, 85], [85, 255, 85], [255, 255, 85], [85, 85, 255], [255, 85, 255], [85, 255, 255], [255, 255, 255],
]

function rgbOf(value: TestCell["fg"], fallback: Rgb): Rgb {
  if (typeof value === "string") {
    const match = /^#([0-9a-f]{6})$/i.exec(value)
    if (match?.[1]) {
      const number = Number.parseInt(match[1], 16)
      return [(number >> 16) & 255, (number >> 8) & 255, number & 255]
    }
    return fallback
  }
  if (typeof value === "number") {
    return ANSI[value] ?? [value % 256, (value * 7) % 256, (value * 13) % 256]
  }
  return fallback
}

const entry = demos.find((one) => one.demo.title.toLowerCase().includes(filter.toLowerCase()) || one.file.includes(filter))
if (!entry) {
  console.error(`no demo matches ${filter}`)
  process.exit(1)
}

const app = createTestApp({ columns, rows, ...entry.demo.options() })
for (let frame = 0; frame < 8; frame++) {
  app.advance(16)
}
if (process.env.PREVIEW_PROBE !== "off") {
  entry.demo.probe?.(app)
}
// PREVIEW_PRESS=4,+,+ or click:30:15 / wheel:30:15:up
for (const step of (process.env.PREVIEW_PRESS ?? "").split(",").filter(Boolean)) {
  const [action, a, b, c] = step.split(":")
  if (action === "click") {
    app.click(Number(a), Number(b))
  } else if (action === "wheel") {
    app.wheel(Number(a), Number(b), c === "up" ? "up" : "down")
  } else if (action) {
    app.press(action)
  }
  app.advance(50)
}
app.advance(Number(process.env.PREVIEW_ADVANCE ?? 1000))

/** A panel around a title, found by its border, so a screenshot can show just the stage. */
function panelAround(title: string) {
  // Search the border rows, not the header, for the title's panel.
  const lines = app.screen()
  const y = lines.findIndex((line, row) => row > 0 && line.includes(title) && line.includes("╭"))
  if (y < 0) {
    return null
  }
  const at = { x: lines[y]?.indexOf(title) ?? 0, y }
  let left = at.x
  while (left > 0 && app.cell(left, at.y).text !== "╭") {
    left--
  }
  let right = at.x
  while (right < columns - 1 && app.cell(right, at.y).text !== "╮") {
    right++
  }
  let bottom = at.y
  while (bottom < rows - 1 && app.cell(left, bottom).text !== "╰") {
    bottom++
  }
  return { x: left, y: at.y, columns: right - left + 1, rows: bottom - at.y + 1 }
}

let region = { x: 0, y: 0, columns, rows }
const titled = process.env.PREVIEW_PANEL
if (titled) {
  const found = panelAround(titled)
  if (!found) {
    console.error(`no panel with ${titled}`)
    process.exit(1)
  }
  region = found
} else if (process.env.PREVIEW_CROP) {
  const [x, y, w, h] = process.env.PREVIEW_CROP.split(",").map(Number)
  region = { x: x ?? 0, y: y ?? 0, columns: w ?? columns, rows: h ?? rows }
}

const width = region.columns * scaleX
const height = region.rows * scaleY
const image = Buffer.alloc(width * height * 3)

function put(x: number, y: number, color: Rgb) {
  if (x < 0 || y < 0 || x >= width || y >= height) {
    return
  }
  const at = (y * width + x) * 3
  image[at] = color[0]
  image[at + 1] = color[1]
  image[at + 2] = color[2]
}

function fill(x0: number, y0: number, w: number, h: number, color: Rgb) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      put(x, y, color)
    }
  }
}

const brailleDots: readonly [number, number, number][] = [
  [0x01, 0, 0], [0x08, 1, 0], [0x02, 0, 1], [0x10, 1, 1],
  [0x04, 0, 2], [0x20, 1, 2], [0x40, 0, 3], [0x80, 1, 3],
]

for (let row = region.y; row < region.y + region.rows; row++) {
  for (let column = region.x; column < region.x + region.columns; column++) {
    const left = (column - region.x) * scaleX
    const top = (row - region.y) * scaleY
    const cell = app.cell(column, row)
    const background = rgbOf(cell.bg, [10, 13, 22])
    const foreground = rgbOf(cell.fg, [230, 235, 245])
    fill(left, top, scaleX, scaleY, background)
    const text = cell.text
    if (!text || text === " ") {
      continue
    }
    const code = text.codePointAt(0) ?? 0
    if (code >= 0x2800 && code <= 0x28ff) {
      const dots = code - 0x2800
      for (const [bit, dx, dy] of brailleDots) {
        if ((dots & bit) !== 0) {
          fill(left + dx * 3, top + dy * 3, 3, 3, foreground)
        }
      }
      continue
    }
    const half = scaleY / 2
    if (text === "█") {
      fill(left, top, scaleX, scaleY, foreground)
    } else if (text === "▀") {
      fill(left, top, scaleX, half, foreground)
    } else if (text === "▄") {
      fill(left, top + half, scaleX, half, foreground)
    } else if (text === "▌") {
      fill(left, top, scaleX / 2, scaleY, foreground)
    } else if (text === "▐") {
      fill(left + scaleX / 2, top, scaleX / 2, scaleY, foreground)
    } else {
      // Stand-in for a glyph: a smaller mark in the cell, so text doesn't read as a wall.
      fill(left + 1, top + 3, scaleX - 2, scaleY - 6, foreground)
    }
  }
}

const header = Buffer.from(`P6\n${width} ${height}\n255\n`, "ascii")
writeFileSync(out, Buffer.concat([header, image]))
console.log(`${entry.demo.title}: ${out} (${width}x${height})`)