import {
  createCanvas,
  createSpring,
  createTransition,
  drawCanvas,
  drawMeter,
  type Easing,
  easeIn,
  easeInOut,
  easeOut,
  type Frame,
  type Key,
  linear,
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
  hsv,
  palette,
  panel,
  raised,
  section,
  surface,
  theme,
} from "./kit.ts"

const hints: readonly Hint[] = [
  ["space", "auto"],
  ["← →", "target"],
  ["1-4", "easing"],
  ["t", "transition"],
  ["drag", "aim"],
]

const EASINGS: readonly { name: string; ease: Easing }[] = [
  { name: "linear", ease: linear },
  { name: "easeIn", ease: easeIn },
  { name: "easeOut", ease: easeOut },
  { name: "easeInOut", ease: easeInOut },
]

function createOptions() {
  const canvas = createCanvas("blocks")
  const curve = createCanvas("braille")
  const lanes = [
    { name: "bouncy", spring: createSpring(0, { stiffness: 120, damping: 11 }), trail: [] as number[] },
    { name: "smooth", spring: createSpring(0, { stiffness: 240, damping: 32 }), trail: [] as number[] },
    { name: "wobbly", spring: createSpring(0, { stiffness: 70, damping: 6 }), trail: [] as number[] },
  ]
  let auto = true
  let nextToggle = 0
  let easing = 0
  let transition = createTransition(0, { duration: 1400, easing: EASINGS[0]?.ease ?? linear })
  let stage = { x: 0, y: 0, columns: 0, rows: 0 }

  function retarget(target: number) {
    for (const lane of lanes) {
      lane.spring.to(target)
    }
  }

  function retime() {
    const current = transition.value
    transition = createTransition(current, { duration: 1400, easing: EASINGS[easing]?.ease ?? linear })
    transition.to(current < 0.5 ? 1 : 0)
  }

  function view(frame: Frame) {
    const body = chrome(frame, {
      title: "motion lab",
      tagline: "springs and transitions move numbers between frames",
      hints,
      right: `${auto ? "auto" : "manual"} · ${EASINGS[easing]?.name ?? "linear"}`,
    })
    const [left, right] = split(body, "columns", [-2, -1], 2)
    const [stageRect, controlsRect] = split(left, "rows", [-1, 4], 1)
    const inside = panel(frame, stageRect, " three springs ")
    paint(frame, inside, surface.background)
    stage = inside
    canvas.resize(inside.columns, inside.rows)

    if (auto) {
      nextToggle += frame.delta
      if (nextToggle > 1400) {
        nextToggle = 0
        retarget(lanes[0]?.spring.target === 1 ? 0 : 1)
      }
    }

    const laneHeight = Math.max(2, Math.floor(canvas.height / lanes.length))
    lanes.forEach((lane, index) => {
      const value = lane.spring.update(frame)
      const top = index * laneHeight
      const center = top + Math.floor(laneHeight / 2)
      // A track, markers at either end, and the last few positions as a fading trail.
      for (let x = 2; x < canvas.width - 2; x += 2) {
        canvas.set(x, top + laneHeight - 1, 0x1b2437)
      }
      const span = Math.max(1, canvas.width - 6)
      const x = 3 + Math.round(value * span)
      canvas.set(3, center, 0x2a3550)
      canvas.set(canvas.width - 3, center, lane.spring.target > 0.5 ? 0x3a4a68 : 0x2a3550)
      lane.trail.push(x)
      if (lane.trail.length > 24) {
        lane.trail.shift()
      }
      const color = hsv(0.5 + index * 0.16, 0.6, 0.95)
      for (let place = 0; place < lane.trail.length - 1; place++) {
        const at = lane.trail[place] ?? 0
        const alpha = 0.1 + 0.35 * (place / Math.max(1, lane.trail.length - 1))
        canvas.set(at, center, hsv(0.5 + index * 0.16, 0.6, alpha))
      }
      canvas.circle(x, center, 1, color)
    })
    for (let index = 1; index < lanes.length; index++) {
      const y = index * laneHeight
      for (let x = 0; x < canvas.width; x++) {
        canvas.set(x, y, 0x141a28)
      }
    }
    drawCanvas(frame, inside, canvas)

    lanes.forEach((lane, index) => {
      const label = `${lane.name}  ${(lane.spring.value * 100).toFixed(0).padStart(3)}%`
      const row = inside.y + Math.floor((index * laneHeight) / 2)
      text(frame, inside.x + 2, row + 1, truncate(label, inside.columns - 4), raised({ fg: palette.muted }))
    })

    const controls = panel(frame, controlsRect, " about these curves ")
    const [springLine, curveLine] = split(controls, "columns", [-1, -1], 2)
    text(frame, springLine.x + 1, controls.y, truncate("A spring keeps its speed.", springLine.columns - 2), raised({ fg: palette.muted }), controls)
    text(frame, springLine.x + 1, controls.y + 1, truncate("120/11 overshoots; 240/32 settles.", springLine.columns - 2), raised({ fg: palette.line }), controls)
    text(frame, curveLine.x + 1, controls.y, truncate("Transition: set duration.", curveLine.columns - 2), raised({ fg: palette.muted }), controls)
    text(frame, curveLine.x + 1, controls.y + 1, truncate("t restarts; 1-4 picks curve.", curveLine.columns - 2), raised({ fg: palette.line }), controls)

    const [curvesRect, readingsRect] = split(right, "rows", [-1, 11], 1)
    const curves = panel(frame, curvesRect, " easings ")
    curve.resize(curves.columns, curves.rows)
    curve.clear()
    EASINGS.forEach((entry, index) => {
      const color = hsv(0.5 + index * 0.16, 0.55, index === easing ? 1 : 0.55)
      for (let x = 0; x < curve.width; x++) {
        const progress = curve.width > 1 ? x / (curve.width - 1) : 0
        const y = Math.round((1 - entry.ease(progress)) * (curve.height - 1))
        curve.set(x, y, color)
      }
    })
    drawCanvas(frame, curves, curve)

    const readings = panel(frame, readingsRect, " readings ")
    let y = section(frame, readings.x + 1, readings.y, readings.columns - 2, "spring value")
    lanes.forEach((lane, index) => {
      text(frame, readings.x + 1, y + index, lane.name.padEnd(7), raised({ fg: palette.muted }), readings)
      text(frame, readings.x + 9, y + index, `${lane.spring.value.toFixed(2)}`, raised({ fg: palette.text }), readings)
      text(frame, readings.x + 15, y + index, `${lane.spring.velocity >= 0 ? "+" : ""}${lane.spring.velocity.toFixed(0)}/s`, raised({ fg: palette.line }), readings)
      const state = lane.spring.moving ? "moving" : "rest"
      text(frame, readings.x + readings.columns - 1 - state.length, y + index, state, raised({ fg: lane.spring.moving ? palette.lime : palette.line }), readings)
    })
    y += 4
    text(frame, readings.x + 1, y, `${EASINGS[easing]?.name ?? "linear"} transition`, raised({ fg: palette.muted }), readings)
    drawMeter(frame, { x: readings.x + 1, y: y + 1, columns: Math.max(1, readings.columns - 2), rows: 1 }, transition.update(frame), {
      style: raised({ fg: palette.accent }),
      track: raised({ fg: palette.line, dim: true }),
    })
  }

  return {
    theme,
    fps: 60,
    mouse: true,
    view,
    keys: (key: Key) => {
      const mouse = key.mouse
      if (mouse && mouse.action === "press" && mouse.button === "left" && stage.columns > 0) {
        if (mouse.x >= stage.x && mouse.x < stage.x + stage.columns) {
          const share = Math.max(0, Math.min(1, (mouse.x - stage.x - 3) / Math.max(1, stage.columns - 6)))
          for (const lane of lanes) {
            lane.spring.to(share)
          }
          return true
        }
      }
      if (matchesShortcut(key, "space")) {
        auto = !auto
        return true
      }
      if (matchesShortcut(key, "left")) {
        auto = false
        retarget(0)
        return true
      }
      if (matchesShortcut(key, "right")) {
        auto = false
        retarget(1)
        return true
      }
      if (key.name === "char" && key.text >= "1" && key.text <= "4") {
        easing = Number(key.text) - 1
        retime()
        return true
      }
      if (matchesShortcut(key, "t")) {
        retime()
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
  title: "Motion lab",
  tagline: "springs, transitions and easing curves",
  hints,
  options: createOptions,
  probe: (app) => {
    for (let step = 0; step < 50; step++) {
      app.advance(16)
    }
    app.press("right")
    for (let step = 0; step < 24; step++) {
      app.advance(16)
    }
    app.press("3")
    app.press("t")
    for (let step = 0; step < 40; step++) {
      app.advance(16)
    }
  },
}

if (import.meta.main) {
  runApp(demo.options())
}
