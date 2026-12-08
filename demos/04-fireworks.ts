import {
  createCanvas,
  drawCanvas,
  drawMeter,
  drawSparkline,
  type Frame,
  type Key,
  matchesShortcut,
  paint,
  runApp,
  split,
  text,
  truncate,
} from "tui"
import {
  chrome,
  type Demo,
  type Hint,
  clamp,
  createRandom,
  hsv,
  palette,
  panel,
  raised,
  section,
  surface,
  theme,
} from "./kit.ts"

const hints: readonly Hint[] = [
  ["space", "launch"],
  ["click", "launch from there"],
  ["a", "auto"],
  ["c", "clear"],
  ["q", "quit"],
]

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  hue: number
  size: number
  trail: number[]
}

/** Deterministic noise for the skyline, so it doesn't shimmer. */
function hash(value: number): number {
  let x = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

function createOptions() {
  const random = createRandom(99)
  const canvas = createCanvas("blocks")
  const shells: Spark[] = []
  const sparks: Spark[] = []
  const flashes: { x: number; y: number; hue: number; life: number; radius: number }[] = []
  let auto = true
  let sinceLaunch = 0
  let launched = 0
  let history: number[] = []
  let stage = { x: 0, y: 0, columns: 0, rows: 0 }

  /** Gravity in pixels a second squared, from the canvas, so the show looks the same at any size. */
  function gravity(): number {
    return Math.max(18, canvas.height * 0.9)
  }

  /**
   * A shell whose apex is always inside the stage: the velocity comes from the height it should
   * reach, rather than a fixed speed that sends it off the top.
   */
  function launch(at: number) {
    const height = canvas.height
    const g = gravity()
    const apex = height * (0.5 + random() * 0.3)
    launched++
    shells.push({
      x: at,
      y: height - 1,
      vx: (random() - 0.5) * canvas.width * 0.06,
      vy: -Math.sqrt(2 * g * apex),
      life: 5,
      max: 5,
      hue: random(),
      size: 1,
      trail: [],
    })
  }

  function explode(shell: Spark) {
    const height = canvas.height
    const width = canvas.width
    const g = gravity()
    const count = 38 + Math.floor(random() * 26)
    // A burst is a share of the stage, not a fixed number of pixels.
    const radius = height * (0.16 + random() * 0.14)
    const form = random()
    const hue = shell.hue
    const x = clamp(shell.x, 1, width - 2)
    const y = clamp(shell.y, 2, height - 3)
    for (let index = 0; index < count; index++) {
      const angle = (index / count) * Math.PI * 2 + (random() - 0.5) * 0.08
      // Most sparks sit on a ring; a few fill it, so the shape reads at a glance.
      const spread = random() < 0.78 ? 0.88 + random() * 0.12 : 0.25 + random() * 0.55
      const reach = Math.max(1.5, radius * spread)
      const speed = Math.sqrt(2 * g * reach)
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1 + random() * 0.55,
        max: 1.55,
        hue: form > 0.8 ? hue + 0.5 : hue + (random() - 0.5) * 0.1,
        size: random() < 0.32 ? 1 : 0,
        trail: [],
      })
    }
    if (sparks.length > 2600) {
      sparks.splice(0, sparks.length - 2600)
    }
    flashes.push({ x, y, hue, life: 0.14, radius: 1 })
  }

  function move(particle: Spark, seconds: number, drag: number) {
    const g = gravity()
    particle.trail.push(particle.x, particle.y)
    if (particle.trail.length > 6) {
      particle.trail.splice(0, 2)
    }
    particle.vy += g * seconds
    particle.vx *= 1 - drag * seconds
    particle.x += particle.vx * seconds
    particle.y += particle.vy * seconds
    particle.life -= seconds
  }

  function drawSky() {
    const height = canvas.height
    const width = canvas.width
    for (let x = 0; x < width; ) {
      const wide = 2 + Math.floor(hash(x * 3 + 1) * 4)
      const tall = 2 + Math.floor(hash(x * 7 + 3) * Math.max(2, height * 0.16))
      const top = height - tall
      canvas.rect(x, top, Math.min(wide, width - x), tall, 0x0d1424)
      for (let wy = top + 1; wy < height - 1; wy += 2) {
        for (let wx = x + 1; wx < Math.min(x + wide - 1, width); wx += 2) {
          if (hash(wx * 13 + wy * 7) > 0.72) {
            canvas.set(wx, wy, 0x243356)
          }
        }
      }
      x += wide
    }
  }

  function view(frame: Frame) {
    const body = chrome(frame, {
      title: "fireworks",
      tagline: "particles, gravity and a canvas of half blocks",
      hints,
      right: `${sparks.length} sparks · ${auto ? "auto" : "manual"}`,
    })
    const [stageRect, sideRect] = split(body, "columns", [-1, 26], 2)
    const inside = panel(frame, stageRect, " the park ")
    paint(frame, inside, surface.background)
    stage = inside
    canvas.resize(inside.columns, inside.rows)

    const seconds = Math.min(0.05, frame.delta / 1000)
    const width = canvas.width
    const height = canvas.height

    if (auto) {
      sinceLaunch += frame.delta
      if (sinceLaunch > 820) {
        sinceLaunch = 0
        launch(width * (0.18 + random() * 0.64))
      }
    }

    for (const particle of shells) {
      move(particle, seconds, 0.1)
      // Explode at the apex, or if a shell somehow reaches the top, there.
      if (particle.vy > -gravity() * 0.15 || particle.y < 1 || particle.life <= 0) {
        explode(particle)
        particle.life = -1
      }
    }
    for (const particle of sparks) {
      move(particle, seconds, 0.55)
    }
    for (let index = flashes.length - 1; index >= 0; index--) {
      const flash = flashes[index]
      if (!flash) {
        continue
      }
      flash.life -= seconds
      flash.radius += seconds * 16
      if (flash.life <= 0) {
        flashes.splice(index, 1)
      }
    }
    for (let index = shells.length - 1; index >= 0; index--) {
      if ((shells[index]?.life ?? 0) <= 0) {
        shells.splice(index, 1)
      }
    }
    for (let index = sparks.length - 1; index >= 0; index--) {
      if ((sparks[index]?.life ?? 0) <= 0 || (sparks[index]?.y ?? 0) > height - 1) {
        sparks.splice(index, 1)
      }
    }

    canvas.clear()
    drawSky()
    // A few stars above the skyline, so the sky has depth.
    for (let star = 0; star < 30; star++) {
      const x = Math.floor(hash(star * 17 + 5) * width)
      const y = Math.floor(hash(star * 29 + 11) * Math.max(1, Math.floor(height * 0.55)))
      if (hash(star * 41 + 3) > 0.72) {
        canvas.set(x, y, 0x25314a)
      }
    }

    const trailOf = (particle: Spark, share: number) => {
      const pairs = particle.trail
      for (let at = 0; at < pairs.length - 2; at += 2) {
        const x = pairs[at] ?? 0
        const y = pairs[at + 1] ?? 0
        const nextX = pairs[at + 2] ?? x
        const nextY = pairs[at + 3] ?? y
        const fade = 0.1 + 0.32 * (at / Math.max(1, pairs.length - 2)) * share
        canvas.line(Math.round(x), Math.round(y), Math.round(nextX), Math.round(nextY), hsv(particle.hue, 0.85, fade))
      }
    }

    for (const flash of flashes) {
      const heat = clamp(flash.life / 0.14, 0, 1)
      canvas.circle(Math.round(flash.x), Math.round(flash.y), Math.max(1, Math.round(flash.radius)), hsv(flash.hue, 0.35, 0.55 + 0.45 * heat))
    }
    for (const particle of shells) {
      trailOf(particle, 1)
      const color = hsv(particle.hue, 0.35, 1)
      canvas.circle(Math.round(particle.x), Math.round(particle.y), 1, color)
    }
    for (const particle of sparks) {
      const life = Math.max(0, particle.life / particle.max)
      trailOf(particle, 0.8)
      const color = hsv(particle.hue, 0.6, 0.45 + 0.55 * life)
      const x = Math.round(particle.x)
      const y = Math.round(particle.y)
      if (particle.size > 0) {
        canvas.circle(x, y, 1, color)
      } else {
        canvas.set(x, y, color)
      }
    }
    drawCanvas(frame, inside, canvas)

    const total = sparks.length + shells.length
    history.push(total)
    if (history.length > 110) {
      history = history.slice(-110)
    }

    // The HUD is laid out from the room it has, so a short terminal doesn't spill its border.
    const side = panel(frame, sideRect, " pyrotechnics ")
    const bottom = side.y + side.rows
    const fits = (row: number) => row < bottom
    let y = section(frame, side.x + 1, side.y, side.columns - 2, "in the air")
    text(frame, side.x + 1, y, String(total).padStart(4, "0"), raised({ fg: palette.accent, bold: true }), side)
    y += 2
    const counts: readonly [string, number, `#${string}`][] = [
      ["shells", shells.length, palette.amber],
      ["sparks", sparks.length, palette.azure],
      ["launched", launched, palette.lime],
    ]
    for (let index = 0; index < counts.length; index++) {
      const [label, value, color] = counts[index] ?? ["", 0, palette.muted]
      if (!fits(y + index)) {
        break
      }
      text(frame, side.x + 1, y + index, label, raised({ fg: palette.muted }), side)
      text(frame, side.x + 10, y + index, String(value), raised({ fg: color }), side)
    }
    y += 4
    // The sparkline takes what's left between the counts and the frame rate.
    const sparkRows = Math.min(5, bottom - y - 5)
    if (sparkRows >= 1) {
      y = section(frame, side.x + 1, y, side.columns - 2, "density") + 1
      drawSparkline(frame, { x: side.x + 1, y, columns: Math.max(1, side.columns - 2), rows: Math.min(sparkRows, bottom - y) }, history, {
        min: 0,
        max: Math.max(40, ...history),
        style: raised({ fg: palette.rose }),
      })
      y += sparkRows + 1
    }
    const fps = frame.fps || 0
    if (fits(y)) {
      text(frame, side.x + 1, y, truncate(`frame rate ${fps ? `${fps}/s` : "—"}`, side.columns - 2), raised({ fg: palette.muted }), side)
    }
    if (fits(y + 1)) {
      drawMeter(frame, { x: side.x + 1, y: y + 1, columns: Math.max(1, side.columns - 2), rows: 1 }, Math.min(1, fps / 60), {
        style: raised({ fg: palette.lime }),
        track: raised({ fg: palette.line, dim: true }),
      })
      y += 2
    }
    if (fits(y + 1)) {
      text(frame, side.x + 1, y + 1, truncate("click the park to aim a shell", side.columns - 2), raised({ fg: palette.line }), side)
    }
  }

  return {
    theme,
    fps: 60,
    mouse: true,
    view,
    keys: (key: Key) => {
      const mouse = key.mouse
      if (mouse && mouse.action === "press" && mouse.button === "left" && stage.columns > 0) {
        if (mouse.x >= stage.x && mouse.x < stage.x + stage.columns && mouse.y >= stage.y && mouse.y < stage.y + stage.rows) {
          launch(mouse.x - stage.x)
          return true
        }
        return false
      }
      if (matchesShortcut(key, "space")) {
        launch(canvas.width * (0.2 + random() * 0.6))
        return true
      }
      if (matchesShortcut(key, "a")) {
        auto = !auto
        return true
      }
      if (matchesShortcut(key, "c")) {
        shells.length = 0
        sparks.length = 0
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
  title: "Fireworks",
  tagline: "canvas particles over a painted sky",
  hints,
  options: createOptions,
  probe: (app) => {
    for (let step = 0; step < 40; step++) {
      app.advance(40)
    }
    app.click(30, 18)
    app.press("space")
    for (let step = 0; step < 30; step++) {
      app.advance(40)
    }
  },
}

if (import.meta.main) {
  runApp(demo.options())
}