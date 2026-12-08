import {
  createCanvas,
  drawCanvas,
  type Frame,
  type Key,
  matchesShortcut,
  paint,
  runApp,
  split,
  text,
  truncate,
} from "tui"
import { chrome, type Demo, type Hint, clamp, hex, hsv, palette as colors, panel, raised, section, theme } from "./kit.ts"

const hints: readonly Hint[] = [
  ["drag", "pan"],
  ["wheel/+/-", "zoom"],
  ["1-4", "set"],
  ["t", "tour"],
  ["p", "color"],
  ["b", "dots"],
  ["r", "reset"],
  ["q", "quit"],
]

/** Three Mandelbrot views worth a jump, at zooms the auto iterations keep sharp. */
const TOUR: readonly { name: string; re: number; im: number; zoom: number }[] = [
  { name: "seahorse valley", re: -0.743643887037151, im: 0.13182590420533, zoom: 600 },
  { name: "elephant valley", re: 0.2925755, im: 0.0149977, zoom: 900 },
  { name: "the spiral", re: -0.7746806106269039, im: -0.1374168856037867, zoom: 3000 },
]

interface Preset {
  name: string
  re: number
  im: number
  span: number
}

/** The four sets, each with a view that shows it off. `span` is the width in complex units. */
const PRESETS: readonly Preset[] = [
  { name: "mandelbrot", re: -0.6, im: 0, span: 3 },
  { name: "burning ship", re: -0.45, im: -0.5, span: 3 },
  { name: "tricorn", re: 0, im: 0, span: 3 },
  { name: "julia", re: 0, im: 0, span: 3.2 },
]

const PALETTES: readonly { name: string; from: number; to: number; saturation: number }[] = [
  { name: "abyss", from: 0.5, to: 0.72, saturation: 0.8 },
  { name: "ember", from: 0.99, to: 1.14, saturation: 0.85 },
  { name: "bloom", from: 0.75, to: 0.91, saturation: 0.6 },
  { name: "verdant", from: 0.26, to: 0.43, saturation: 0.62 },
]

const INSIDE = 0x04060c
const SIZE = 64
const MIN_ZOOM = 1
const MAX_ZOOM = 1e12

function buildPalette(index: number): number[] {
  const palette = PALETTES[index] ?? PALETTES[0]
  const entries: number[] = []
  for (let step = 0; step < SIZE; step++) {
    const at = step / SIZE
    const hue = (palette?.from ?? 0) + ((palette?.to ?? 1) - (palette?.from ?? 0)) * at
    const value = 0.1 + 0.9 * Math.pow(Math.sin(Math.PI * at), 1.15)
    entries.push(hsv(hue, palette?.saturation ?? 0.7, value))
  }
  return entries
}

function zoomLabel(zoom: number): string {
  if (zoom < 100) {
    return `×${zoom.toFixed(zoom < 10 ? 2 : 1)}`
  }
  if (zoom < 1e6) {
    return `×${zoom >= 1e4 ? Math.round(zoom).toLocaleString("en-US") : zoom.toFixed(0)}`
  }
  return `×${zoom.toExponential(1)}`
}

function createOptions() {
  let mode: "braille" | "blocks" = "braille"
  let canvas = createCanvas(mode)
  const palette = buildPalette(0)
  let formula = 0
  let re = PRESETS[0]?.re ?? 0
  let im = PRESETS[0]?.im ?? 0
  let zoom = 1
  let iterations = 220
  let paletteIndex = 0
  let julia = { re: -0.8, im: 0.156 }
  let dirty = true
  let renderMs = 0
  let stage = { x: 0, y: 0, columns: 0, rows: 0 }
  let pointer = { x: -1, y: -1 }
  let dragging: { x: number; y: number; moved: boolean } | null = null
  let tourStep = -1

  /** Iterations grow with the zoom, so detail keeps up without giving up control. */
  function iterationLimit(): number {
    const floor = Math.round(80 + 40 * Math.log2(Math.max(1, zoom)))
    return clamp(Math.max(iterations, floor), 64, 2400)
  }

  function escape(cr: number, ci: number, limit: number): number {
    let zr = 0
    let zi = 0
    if (formula === 3) {
      zr = cr
      zi = ci
    }
    for (let step = 0; step < limit; step++) {
      const x2 = zr * zr
      const y2 = zi * zi
      const sum = x2 + y2
      if (sum > 4) {
        return Math.max(0, step + 1 - Math.log2(Math.max(1e-12, Math.log2(Math.sqrt(sum)))))
      }
      if (formula === 1) {
        const ax = Math.abs(zr)
        const ay = Math.abs(zi)
        zi = 2 * ax * ay + ci
        zr = ax * ax - ay * ay + cr
      } else if (formula === 2) {
        zi = -2 * zr * zi + ci
        zr = x2 - y2 + cr
      } else if (formula === 3) {
        zi = 2 * zr * zi + julia.im
        zr = x2 - y2 + julia.re
      } else {
        zi = 2 * zr * zi + ci
        zr = x2 - y2 + cr
      }
    }
    return -1
  }

  function span(): number {
    return (PRESETS[formula]?.span ?? 3) / zoom
  }

  /** Complex units a pixel covers. Pixels are square whichever canvas packs the cell. */
  function unit(): number {
    return span() / Math.max(1, canvas.width)
  }

  /** Canvas pixels across a cell: braille has two, blocks one. */
  function columnsPerCell(): number {
    return mode === "braille" ? 2 : 1
  }

  /** Canvas pixels down a cell: braille has four, blocks two. */
  function rowsPerCell(): number {
    return mode === "braille" ? 4 : 2
  }

  /** The complex point under a cell of the stage. */
  function pointAt(cellX: number, cellY: number): { re: number; im: number } {
    const scale = unit()
    const px = (cellX - stage.x) * columnsPerCell() + 0.5
    const py = (cellY - stage.y) * rowsPerCell() + 0.5
    return {
      re: re + (px - canvas.width / 2) * scale,
      im: im + (py - canvas.height / 2) * scale,
    }
  }

  function zoomAt(cellX: number, cellY: number, factor: number) {
    const point = pointAt(cellX, cellY)
    const next = clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM)
    const ratio = next / zoom
    re = point.re + (re - point.re) / ratio
    im = point.im + (im - point.im) / ratio
    zoom = next
    dirty = true
  }

  function takeTour() {
    tourStep = (tourStep + 1) % TOUR.length
    const spot = TOUR[tourStep]
    if (!spot) {
      return
    }
    formula = 0
    re = spot.re
    im = spot.im
    zoom = spot.zoom
    dirty = true
  }

  function selectFormula(index: number) {
    const preset = PRESETS[index]
    if (!preset) {
      return
    }
    formula = index
    re = preset.re
    im = preset.im
    zoom = 1
    iterations = 220
    if (index === 3) {
      julia = { re: -0.8, im: 0.156 }
    }
    dirty = true
  }

  function render() {
    const columns = canvas.width
    const height = canvas.height
    if (columns <= 0 || height <= 0) {
      return
    }
    const started = performance.now()
    const limit = iterationLimit()
    // Inside the set stays empty, so the painted background shows and the dots describe
    // the set itself: a braille cell then has four times the edge of a block cell.
    canvas.clear()
    // Braille pixels are 2 by 4 to a cell, and square in the complex plane, so the
    // image is four times sharper than one colour a cell.
    const scale = span() / columns
    for (let py = 0; py < height; py++) {
      const ci = im + (py - height / 2 + 0.5) * scale
      for (let px = 0; px < columns; px++) {
        const cr = re + (px - columns / 2 + 0.5) * scale
        const value = escape(cr, ci, limit)
        if (value >= 0) {
          canvas.set(px, py, palette[Math.floor(Math.pow(value, 0.9) * 1.8) % palette.length] ?? palette[0] ?? 0)
        }
      }
    }
    renderMs = performance.now() - started
    dirty = false
  }

  function view(frame: Frame) {
    const preset = PRESETS[formula] ?? PRESETS[0]
    const limit = iterationLimit()
    const body = chrome(frame, {
      title: "fractal",
      tagline: "escape-time worlds, one canvas pixel at a time",
      hints,
      right: `${preset?.name ?? ""} · ${zoomLabel(zoom)} · ${limit} it`,
    })
    const [stageRect, sideRect] = split(body, "columns", [-1, 28], 2)
    const inside = panel(frame, stageRect, ` ${preset?.name ?? ""} `)
    paint(frame, inside, { bg: hex(INSIDE) })
    stage = inside

    const expectedWidth = mode === "braille" ? inside.columns * 2 : inside.columns
    const expectedHeight = inside.rows * rowsPerCell()
    if (canvas.width !== expectedWidth || canvas.height !== expectedHeight) {
      canvas.resize(inside.columns, inside.rows)
      dirty = true
    }
    if (dirty) {
      render()
    }
    drawCanvas(frame, inside, canvas)

    // What the explorer is looking at.
    const side = panel(frame, sideRect, " view ")
    const bottom = side.y + side.rows
    let y = section(frame, side.x + 1, side.y, side.columns - 2, "coordinates")
    const digits = clamp(2 + Math.ceil(Math.log10(zoom)), 4, 14)
    const number = (value: number, places: number) => {
      const rounded = Math.abs(value) < 1e-15 ? 0 : value
      return rounded.toFixed(places)
    }
    const field = (label: string, value: string, style = raised({ fg: colors.text })) => {
      if (y + 1 >= bottom) {
        return
      }
      text(frame, side.x + 1, y, label, raised({ fg: colors.muted }), side)
      text(frame, side.x + 1, y + 1, truncate(value, side.columns - 2), style, side)
      y += 2
    }
    field("re", number(re, digits))
    field("im", number(im, digits))
    field("zoom", zoomLabel(zoom), raised({ fg: colors.accent, bold: true }))
    field("iterations", `${limit}${limit > iterations ? " (auto)" : ""}`)
    field("render", `${renderMs.toFixed(1)} ms · ${((canvas.width * canvas.height) / 1000).toFixed(1)}k px`)
    field("palette", PALETTES[paletteIndex]?.name ?? "")
    // The label belongs to the exact spot, so panning away drops it.
    const landmark = TOUR.findIndex((spot) => spot.re === re && spot.im === im && spot.zoom === zoom)
    if (landmark >= 0) {
      field("tour", TOUR[landmark]?.name ?? "", raised({ fg: colors.violet }))
    }
    field("canvas", `${mode} · ${((canvas.width * canvas.height) / 1000).toFixed(1)}k px`)
    if (formula === 3 && y + 1 < bottom) {
      field("julia c", `${julia.re.toFixed(4)} ${julia.im >= 0 ? "+" : "−"} ${Math.abs(julia.im).toFixed(4)}i`, raised({ fg: colors.violet }))
    }
    if (zoom > 1e10 && y < bottom) {
      text(frame, side.x + 1, y, "double precision is nearly spent", raised({ fg: colors.amber }), side)
      y += 2
    }

    const inStage =
      pointer.x >= stage.x && pointer.x < stage.x + stage.columns && pointer.y >= stage.y && pointer.y < stage.y + stage.rows
    if (inStage && y + 2 < bottom && canvas.width > 0) {
      const point = pointAt(pointer.x, pointer.y)
      const escaped = escape(point.re, point.im, limit)
      text(frame, side.x + 1, y, "POINTER", raised({ fg: colors.muted, bold: true }), side)
      text(frame, side.x + 1, y + 1, truncate(`${number(point.re, 6)}, ${number(point.im, 6)}`, side.columns - 2), raised({ fg: colors.line }), side)
      text(
        frame,
        side.x + 1,
        y + 2,
        escaped < 0 ? "inside the set" : `escapes after ${Math.round(escaped)}`,
        raised({ fg: escaped < 0 ? colors.amber : colors.lime }),
        side,
      )
      y += 4
    }

    if (formula === 3 && y + 1 < bottom) {
      text(frame, side.x + 1, y, truncate("move to steer c", side.columns - 2), raised({ fg: colors.line }), side)
    } else if (y + 1 < bottom) {
      text(frame, side.x + 1, y, truncate("wheel zooms · drag pans", side.columns - 2), raised({ fg: colors.line }), side)
    }
  }

  return {
    theme,
    mouse: true,
    view,
    keys: (key: Key, frame: Frame) => {
      const mouse = key.mouse
      if (mouse) {
        const inside =
          mouse.x >= stage.x && mouse.x < stage.x + stage.columns && mouse.y >= stage.y && mouse.y < stage.y + stage.rows
        if (inside) {
          pointer = { x: mouse.x, y: mouse.y }
        }
        if (mouse.action === "move" || mouse.action === "drag") {
          if (mouse.action === "move" && formula === 3 && inside) {
            // The pointer walks the c plane: re in [-2, 1], im in [-1.5, 1.5].
            const fx = (mouse.x - stage.x) / Math.max(1, stage.columns - 1)
            const fy = (mouse.y - stage.y) / Math.max(1, stage.rows - 1)
            julia = { re: -2 + fx * 3, im: -1.5 + fy * 3 }
            dirty = true
          }
          if (mouse.action === "drag" && dragging) {
            const dx = mouse.x - dragging.x
            const dy = mouse.y - dragging.y
            if (dx !== 0 || dy !== 0) {
              const scale = unit()
              re -= dx * columnsPerCell() * scale
              im -= dy * rowsPerCell() * scale
              dragging.x = mouse.x
              dragging.y = mouse.y
              dragging.moved = true
              dirty = true
            }
          }
          frame.redraw()
          return true
        }
        if (mouse.action === "press" && mouse.button === "left") {
          dragging = { x: mouse.x, y: mouse.y, moved: false }
          frame.redraw()
          return true
        }
        if (mouse.action === "release") {
          const wasClick = dragging !== null && !dragging.moved
          dragging = null
          if (wasClick && inside) {
            zoomAt(mouse.x, mouse.y, key.shift ? 0.5 : 2)
          }
          frame.redraw()
          return true
        }
        if (mouse.action === "scroll-up" || mouse.action === "scroll-down") {
          if (inside) {
            zoomAt(mouse.x, mouse.y, mouse.action === "scroll-up" ? 1.4 : 1 / 1.4)
            frame.redraw()
          }
          return true
        }
      }

      if (key.name === "char" && key.base === "q") {
        process.exit(0)
      }
      if (matchesShortcut(key, "ctrl+q")) {
        process.exit(0)
      }
      if (key.name === "char" && key.text >= "1" && key.text <= "4") {
        selectFormula(Number(key.text) - 1)
        frame.redraw()
        return true
      }
      if (matchesShortcut(key, "p")) {
        paletteIndex = (paletteIndex + 1) % PALETTES.length
        const next = buildPalette(paletteIndex)
        for (let index = 0; index < next.length; index++) {
          palette[index] = next[index] ?? INSIDE
        }
        dirty = true
        frame.redraw()
        return true
      }
      if (matchesShortcut(key, "r")) {
        selectFormula(formula)
        frame.redraw()
        return true
      }
      if (matchesShortcut(key, "t")) {
        takeTour()
        frame.redraw()
        return true
      }
      if (matchesShortcut(key, "b")) {
        mode = mode === "braille" ? "blocks" : "braille"
        canvas = createCanvas(mode)
        dirty = true
        frame.redraw()
        return true
      }
      if (key.name === "char" && (key.text === "," || key.text === "<")) {
        iterations = clamp(iterations - 40, 64, 1600)
        dirty = true
        frame.redraw()
        return true
      }
      if (key.name === "char" && (key.text === "." || key.text === ">")) {
        iterations = clamp(iterations + 40, 64, 1600)
        dirty = true
        frame.redraw()
        return true
      }
      if (matchesShortcut(key, "+") || matchesShortcut(key, "=")) {
        zoomAt(stage.x + stage.columns / 2, stage.y + stage.rows / 2, 1.6)
        frame.redraw()
        return true
      }
      if (matchesShortcut(key, "-") || matchesShortcut(key, "_")) {
        zoomAt(stage.x + stage.columns / 2, stage.y + stage.rows / 2, 1 / 1.6)
        frame.redraw()
        return true
      }

      const panX = span() * (key.shift ? 0.02 : 0.1)
      const panY = panX * 2
      if (matchesShortcut(key, "left") || (key.name === "char" && key.base === "a")) {
        re -= panX
        dirty = true
        frame.redraw()
        return true
      }
      if (matchesShortcut(key, "right") || (key.name === "char" && key.base === "d")) {
        re += panX
        dirty = true
        frame.redraw()
        return true
      }
      if (matchesShortcut(key, "up") || (key.name === "char" && key.base === "w")) {
        im -= panY
        dirty = true
        frame.redraw()
        return true
      }
      if (matchesShortcut(key, "down") || (key.name === "char" && key.base === "s")) {
        im += panY
        dirty = true
        frame.redraw()
        return true
      }
      return false
    },
  } as const
}

export const demo: Demo = {
  title: "Fractal",
  tagline: "Mandelbrot, Burning Ship, Tricorn and a live Julia set",
  hints,
  options: createOptions,
  probe: (app) => {
    app.press("t")
    app.press("p")
    app.press("+")
    app.press("r")
    app.press("p")
    app.advance(100)
  },
}

if (import.meta.main) {
  runApp(demo.options())
}