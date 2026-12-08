import {
  createCanvas,
  drawCanvas,
  drawMeter,
  drawSparkline,
  type Frame,
  type Key,
  matchesShortcut,
  runApp,
  split,
  text,
  truncate,
} from "tui"
import { chrome, type Demo, type Hint, createRandom, hsv, palette, panel, raised, section, theme } from "./kit.ts"

const hints: readonly Hint[] = [
  ["space", "pause"],
  ["r", "reseed"],
  ["g", "glider"],
  ["+/-", "speed"],
  ["drag", "draw cells"],
]

const RULES = ["B3/S23", "every cell counts its eight", "neighbours on a torus"]

function createOptions() {
  const canvas = createCanvas("braille")
  const random = createRandom(2024)
  const grid = { width: 0, height: 0, cells: new Uint8Array(0), next: new Uint8Array(0) }
  let generation = 0
  let population = 0
  let paused = false
  let speed = 12
  let accumulator = 0
  let history: number[] = []
  let stage = { x: 0, y: 0, columns: 0, rows: 0 }

  function ensure(width: number, height: number) {
    if (width === grid.width && height === grid.height) {
      return
    }
    const next = new Uint8Array(width * height)
    for (let y = 0; y < Math.min(height, grid.height); y++) {
      for (let x = 0; x < Math.min(width, grid.width); x++) {
        next[y * width + x] = grid.cells[y * grid.width + x] ?? 0
      }
    }
    grid.width = width
    grid.height = height
    grid.cells = next
    grid.next = new Uint8Array(width * height)
    if (population === 0) {
      seed()
    }
  }

  function seed() {
    grid.cells.fill(0)
    for (let blob = 0; blob < 14; blob++) {
      const x = Math.floor(random() * Math.max(1, grid.width - 8))
      const y = Math.floor(random() * Math.max(1, grid.height - 6))
      for (let py = 0; py < 5; py++) {
        for (let px = 0; px < 7; px++) {
          if (random() < 0.45) {
            const index = (y + py) * grid.width + (x + px)
            if (index >= 0 && index < grid.cells.length) {
              grid.cells[index] = 1
            }
          }
        }
      }
    }
    generation = 0
    history = []
    count()
  }

  function count() {
    let alive = 0
    for (let index = 0; index < grid.cells.length; index++) {
      alive += grid.cells[index] ?? 0
    }
    population = alive
  }

  function step() {
    const { width, height, cells, next } = grid
    if (width === 0 || height === 0) {
      return
    }
    let alive = 0
    for (let y = 0; y < height; y++) {
      const up = ((y - 1 + height) % height) * width
      const down = ((y + 1) % height) * width
      const row = y * width
      for (let x = 0; x < width; x++) {
        const left = (x - 1 + width) % width
        const right = (x + 1) % width
        const neighbours =
          (cells[up + left] ?? 0) +
          (cells[up + x] ?? 0) +
          (cells[up + right] ?? 0) +
          (cells[row + left] ?? 0) +
          (cells[row + right] ?? 0) +
          (cells[down + left] ?? 0) +
          (cells[down + x] ?? 0) +
          (cells[down + right] ?? 0)
        const was = cells[row + x] ?? 0
        const now = neighbours === 3 || (was === 1 && neighbours === 2) ? 1 : 0
        next[row + x] = now
        alive += now
      }
    }
    grid.cells = grid.next
    grid.next = cells
    generation++
    population = alive
    history.push(alive)
    if (history.length > 120) {
      history = history.slice(-120)
    }
  }

  function brush(x: number, y: number, erase: boolean) {
    const radius = 2
    for (let py = y - radius; py <= y + radius; py++) {
      for (let px = x - radius; px <= x + radius; px++) {
        if (px < 0 || py < 0 || px >= grid.width || py >= grid.height) {
          continue
        }
        if ((px - x) ** 2 + (py - y) ** 2 > radius * radius + 1) {
          continue
        }
        grid.cells[py * grid.width + px] = erase ? 0 : 1
      }
    }
    count()
  }

  function glider() {
    const x = Math.floor(grid.width / 2)
    const y = Math.floor(grid.height / 2)
    const shape = [
      [1, 0],
      [2, 1],
      [0, 2],
      [1, 2],
      [2, 2],
    ]
    for (const [dx, dy] of shape) {
      const index = (y + (dy ?? 0)) * grid.width + (x + (dx ?? 0))
      grid.cells[index] = 1
    }
    count()
  }

  function view(frame: Frame) {
    const body = chrome(frame, {
      title: "petri",
      tagline: "Conway's life in braille, eight cells to a column",
      hints,
      right: `${paused ? "paused" : `${speed}/s`} · gen ${generation}`,
    })
    const [stageRect, sideRect] = split(body, "columns", [-1, 26], 2)
    const inside = panel(frame, stageRect, " colony ")
    stage = inside

    canvas.resize(inside.columns, inside.rows)
    ensure(canvas.width, canvas.height)

    if (!paused) {
      accumulator += frame.delta
      const interval = 1000 / speed
      while (accumulator >= interval) {
        accumulator -= interval
        step()
      }
    }

    canvas.clear()
    const light = paused ? 0.55 : 0.85
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        if (grid.cells[y * grid.width + x] !== 1) {
          continue
        }
        const hue = 0.5 + 0.12 * Math.sin(x * 0.045 + frame.time * 0.0004) + 0.05 * Math.sin(y * 0.09)
        canvas.set(x, y, hsv(hue, 0.62, light))
      }
    }
    drawCanvas(frame, inside, canvas)
    if (paused) {
      text(frame, inside.x + 1, inside.y + inside.rows - 1, "❚❚ paused", raised({ fg: palette.amber }), inside)
    }

    const side = panel(frame, sideRect, " readings ")
    let y = section(frame, side.x + 1, side.y, side.columns - 2, "generation")
    text(frame, side.x + 1, y, String(generation).padStart(6, "0"), raised({ fg: palette.accent, bold: true }), side)
    y += 2
    text(frame, side.x + 1, y, "POPULATION", raised({ fg: palette.muted, bold: true }), side)
    y++
    text(frame, side.x + 1, y, String(population), raised({ fg: palette.lime, bold: true }), side)
    text(frame, side.x + 1, y + 1, `${((population / Math.max(1, grid.width * grid.height)) * 100).toFixed(1)}% of the dish`, raised({ fg: palette.muted }), side)
    y += 3
    drawMeter(frame, { x: side.x + 1, y, columns: Math.max(1, side.columns - 2), rows: 1 }, population / Math.max(1, grid.width * grid.height), {
      style: raised({ fg: palette.lime }),
      track: raised({ fg: palette.line, dim: true }),
    })
    y += 2
    section(frame, side.x + 1, y, side.columns - 2, "history")
    drawSparkline(frame, { x: side.x + 1, y: y + 2, columns: Math.max(1, side.columns - 2), rows: 4 }, history, {
      min: 0,
      max: Math.max(40, ...history),
      style: raised({ fg: palette.accent }),
    })
    y += 7
    text(frame, side.x + 1, y, RULES[0] ?? "", raised({ fg: palette.violet }), side)
    text(frame, side.x + 1, y + 1, truncate(RULES[1] ?? "", side.columns - 2), raised({ fg: palette.muted }), side)
    text(frame, side.x + 1, y + 2, truncate(RULES[2] ?? "", side.columns - 2), raised({ fg: palette.muted }), side)
    text(frame, side.x + 1, y + 4, "eight dots a column", raised({ fg: palette.line }), side)
    text(frame, side.x + 1, y + 5, "two by four in every cell", raised({ fg: palette.line }), side)
  }

  return {
    theme,
    fps: 30,
    mouse: true,
    view,
    keys: (key: Key) => {
      const mouse = key.mouse
      if (mouse && (mouse.action === "press" || mouse.action === "drag") && stage.columns > 0) {
        const x = (mouse.x - stage.x) * 2
        const y = (mouse.y - stage.y) * 4
        if (mouse.x >= stage.x && mouse.x < stage.x + stage.columns && mouse.y >= stage.y && mouse.y < stage.y + stage.rows) {
          brush(x, y, mouse.action === "press" && mouse.button === "right")
        }
        return true
      }
      if (matchesShortcut(key, "space")) {
        paused = !paused
        return true
      }
      if (matchesShortcut(key, "r")) {
        seed()
        return true
      }
      if (matchesShortcut(key, "c")) {
        grid.cells.fill(0)
        count()
        return true
      }
      if (matchesShortcut(key, "g")) {
        glider()
        return true
      }
      if (matchesShortcut(key, "s")) {
        step()
        return true
      }
      if (matchesShortcut(key, "+") || matchesShortcut(key, "=")) {
        speed = Math.min(60, speed + 2)
        return true
      }
      if (matchesShortcut(key, "-")) {
        speed = Math.max(2, speed - 2)
        return true
      }
      if (key.name === "char" && key.base === "q") {
        process.exit(0)
      }
      return false
    },
  } as const
}

export const demo: Demo = {
  title: "Petri",
  tagline: "Conway's life in braille",
  hints,
  options: createOptions,
  probe: (app) => {
    app.advance(600)
    app.click(20, 10)
    app.press("g")
    app.press("space")
    app.advance(300)
  },
}

if (import.meta.main) {
  runApp(demo.options())
}
