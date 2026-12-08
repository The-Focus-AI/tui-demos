import {
  createCamera,
  createFixedStep,
  createSprite,
  createTilemap,
  drawMeter,
  drawSprite,
  drawTilemap,
  type Frame,
  Hit,
  type Key,
  lerp,
  matchesShortcut,
  moveBody,
  runApp,
  split,
  text,
} from "tui"
import { chrome, type Demo, type Hint, clamp, createRandom, palette, panel, raised, section, theme } from "./kit.ts"

const hints: readonly Hint[] = [
  ["wasd / arrows", "move"],
  ["r", "new vault"],
  ["q", "quit"],
]

const MAP_WIDTH = 101
const MAP_HEIGHT = 41
const GEMS = 10
const SPEED = 7

interface Gem {
  x: number
  y: number
}

function createOptions() {
  const player = createSprite(["@"], {
    "@": { char: "☺", fg: palette.accent, bold: true },
  })
  const camera = createCamera()
  const input = { x: 0, y: 0 }
  let seed = 7
  let rows: string[] = []
  let map = createTilemap(["#"], { "#": { solid: true } })
  const body = { x: 1, y: 1, columns: 0.7, rows: 0.7 }
  let previous = { x: 1, y: 1 }
  let gems: Gem[] = []
  let found = 0
  let steps = 0
  let stage = { x: 0, y: 0, columns: 0, rows: 0 }

  function build() {
    const random = createRandom(seed)
    const cells = new Array<string>(MAP_WIDTH * MAP_HEIGHT).fill("#")
    const at = (x: number, y: number) => y * MAP_WIDTH + x
    const carve = (x: number, y: number) => {
      cells[at(x, y)] = "."
      const directions = [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ]
      for (let index = directions.length - 1; index > 0; index--) {
        const swap = Math.floor(random() * (index + 1))
        const temp = directions[index]
        directions[index] = directions[swap] ?? [0, 0]
        directions[swap] = temp ?? [0, 0]
      }
      for (const [dx, dy] of directions) {
        const nx = x + (dx ?? 0)
        const ny = y + (dy ?? 0)
        if (nx < 1 || ny < 1 || nx >= MAP_WIDTH - 1 || ny >= MAP_HEIGHT - 1) {
          continue
        }
        if (cells[at(nx, ny)] !== "#") {
          continue
        }
        cells[at(x + (dx ?? 0) / 2, y + (dy ?? 0) / 2)] = "."
        carve(nx, ny)
      }
    }
    carve(1, 1)

    // Dead ends make good hiding places for a gem.
    const deadEnds: Gem[] = []
    for (let y = 1; y < MAP_HEIGHT - 1; y++) {
      for (let x = 1; x < MAP_WIDTH - 1; x++) {
        if (cells[at(x, y)] !== ".") {
          continue
        }
        let open = 0
        if (cells[at(x - 1, y)] === ".") open++
        if (cells[at(x + 1, y)] === ".") open++
        if (cells[at(x, y - 1)] === ".") open++
        if (cells[at(x, y + 1)] === ".") open++
        if (open === 1 && Math.hypot(x - 1, y - 1) > 14) {
          deadEnds.push({ x, y })
        }
      }
    }
    gems = []
    const chosen: Gem[] = []
    for (let attempt = 0; attempt < 800 && gems.length < GEMS && deadEnds.length > 0; attempt++) {
      const gem = deadEnds[Math.floor(random() * deadEnds.length)]
      if (!gem) {
        continue
      }
      if (chosen.some((one) => Math.hypot(one.x - gem.x, one.y - gem.y) < 16)) {
        continue
      }
      chosen.push(gem)
      gems.push(gem)
      cells[at(gem.x, gem.y)] = "*"
    }

    rows = []
    for (let y = 0; y < MAP_HEIGHT; y++) {
      rows.push(cells.slice(y * MAP_WIDTH, (y + 1) * MAP_WIDTH).join(""))
    }
    map = createTilemap(rows, {
      "#": { char: "█", fg: palette.line, solid: true },
      ".": { char: "·", fg: "#33415c" },
      "*": { char: "◆", fg: palette.amber },
    })
    body.x = 1
    body.y = 1
    previous = { x: 1, y: 1 }
    found = 0
    steps = 0
    camera.follow(1, 1, Math.max(1, stage.columns), Math.max(1, stage.rows), map)
  }

  const fixed = createFixedStep((seconds) => {
    let dx = input.x
    let dy = input.y
    const length = Math.hypot(dx, dy)
    if (length > 0) {
      dx /= length
      dy /= length
    }
    previous = { x: body.x, y: body.y }
    const hit = moveBody(map, body, dx * SPEED * seconds, dy * SPEED * seconds)
    if (hit !== 0) {
      steps++
    }
    const cellX = Math.floor(body.x + body.columns / 2)
    const cellY = Math.floor(body.y + body.rows / 2)
    if (map.get(cellX, cellY) === "*") {
      map.set(cellX, cellY, ".")
      found++
    }
    void Hit
  })

  build()

  function run() {
    fixed.reset()
  }

  function view(frame: Frame) {
    const bodyRect = chrome(frame, {
      title: "vault",
      tagline: "a maze, a sprite, a camera that follows it",
      hints,
      right: `${found}/${gems.length} gems · ${map.columns}×${map.rows}`,
    })
    const [stageRect, sideRect] = split(bodyRect, "columns", [-1, 26], 2)
    const inside = panel(frame, stageRect, " hall of gems ")
    stage = inside

    input.x =
      (frame.held("right") || frame.held("d") ? 1 : 0) - (frame.held("left") || frame.held("a") ? 1 : 0)
    input.y =
      (frame.held("down") || frame.held("s") ? 1 : 0) - (frame.held("up") || frame.held("w") ? 1 : 0)

    const alpha = fixed.update(frame)
    const drawX = lerp(previous.x, body.x, alpha)
    const drawY = lerp(previous.y, body.y, alpha)
    camera.follow(drawX + 0.35, drawY + 0.35, inside.columns, inside.rows, map)
    drawTilemap(frame, map, inside, camera)
    drawSprite(frame, player, inside.x + Math.round(drawX) - camera.x, inside.y + Math.round(drawY) - camera.y, inside)

    // The nearest gem, as a direction.
    const cellX = Math.floor(body.x + 0.35)
    const cellY = Math.floor(body.y + 0.35)
    let nearest: Gem | null = null
    let best = Infinity
    for (const gem of gems) {
      const distance = Math.hypot(gem.x - cellX, gem.y - cellY)
      if (distance < best) {
        best = distance
        nearest = gem
      }
    }

    const side = panel(frame, sideRect, " compass ")
    let y = section(frame, side.x + 1, side.y, side.columns - 2, "gems")
    text(frame, side.x + 1, y, `${found} / ${gems.length}`, raised({ fg: palette.amber, bold: true }), side)
    y += 2
    drawMeter(frame, { x: side.x + 1, y, columns: Math.max(1, side.columns - 2), rows: 1 }, gems.length ? found / gems.length : 0, {
      style: raised({ fg: palette.amber }),
      track: raised({ fg: palette.line, dim: true }),
    })
    y += 2
    const arrow = nearest === null ? "·" : arrowTo(nearest.x - cellX, nearest.y - cellY)
    text(frame, side.x + 1, y, `${arrow} nearest gem`, raised({ fg: palette.accent, bold: true }), side)
    text(frame, side.x + 1, y + 1, nearest === null ? "cleared" : `${Math.round(best)} cells away`, raised({ fg: palette.muted }), side)
    y += 3
    text(frame, side.x + 1, y, "POSITION", raised({ fg: palette.muted, bold: true }), side)
    text(frame, side.x + 1, y + 1, `${cellX}, ${cellY}`, raised({ fg: palette.text }), side)
    y += 3
    text(frame, side.x + 1, y, "SPEED", raised({ fg: palette.muted, bold: true }), side)
    text(frame, side.x + 1, y + 1, `${SPEED} cells/s`, raised({ fg: palette.text }), side)
    text(frame, side.x + 1, y + 2, `${steps} bumps`, raised({ fg: palette.line }), side)
    y += 4
    text(frame, side.x + 1, y, "frame rate", raised({ fg: palette.muted }), side)
    drawMeter(frame, { x: side.x + 1, y: y + 1, columns: Math.max(1, side.columns - 2), rows: 1 }, clamp((frame.fps || 0) / 60, 0, 1), {
      style: raised({ fg: palette.lime }),
      track: raised({ fg: palette.line, dim: true }),
    })
    text(frame, side.x + 1, y + 3, "◆ gem    ☺ you", raised({ fg: palette.line }), side)

    if (found === gems.length) {
      const width = 26
      const x = inside.x + Math.max(0, Math.floor((inside.columns - width) / 2))
      const at = inside.y + Math.floor(inside.rows / 2)
      text(frame, x, at - 1, " V A U L T   C L E A R E D ".slice(0, width), raised({ fg: palette.amber, bg: palette.overlay, bold: true }))
      text(frame, x, at, " r for a fresh maze ", raised({ fg: palette.muted, bg: palette.overlay }))
    }
  }

  return {
    theme,
    fps: 60,
    heldKeys: true,
    view,
    keys: (key: Key) => {
      if (matchesShortcut(key, "r")) {
        seed++
        build()
        run()
        return true
      }
      if (key.name === "char" && key.base === "q") {
        process.exit(0)
      }
      return false
    },
  } as const
}

function arrowTo(dx: number, dy: number): string {
  const angle = Math.atan2(dy, dx)
  const index = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8
  return ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"][index] ?? "·"
}

export const demo: Demo = {
  title: "Vault",
  tagline: "a maze, a sprite and a camera, on a fixed step",
  hints,
  options: createOptions,
  probe: (app) => {
    for (let step = 0; step < 30; step++) {
      app.advance(16)
    }
    app.input("\u001b[B")
    for (let step = 0; step < 40; step++) {
      app.advance(16)
    }
    app.press("r")
    app.advance(100)
  },
}

if (import.meta.main) {
  runApp(demo.options())
}
