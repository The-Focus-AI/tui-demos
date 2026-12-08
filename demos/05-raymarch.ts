import {
  drawMeter,
  drawShader,
  type Frame,
  type Key,
  matchesShortcut,
  rgb,
  runApp,
  split,
  text,
} from "tui"
import { chrome, type Demo, type Hint, palette, panel, raised, section, theme } from "./kit.ts"

const hints: readonly Hint[] = [
  ["tab", "next scene"],
  ["1-3", "pick a scene"],
  ["mouse", "turn the camera"],
  ["q", "quit"],
]

const SCENES = ["torus", "tunnel", "plasma"]

function createOptions() {
  let scene = 0
  let width = 1
  let height = 1
  let sinA = 0
  let cosA = 1
  let sinB = 0
  let cosB = 1
  let yaw = 0

  function plasma(x: number, y: number, time: number) {
    const u = x / height
    const v = y / height
    const value =
      Math.sin(u * 6 + time) +
      Math.sin((v * 5 - time) * 1.3) +
      Math.sin((u + v) * 4 + time * 0.7) +
      Math.sin(Math.hypot(u - 0.9 - Math.sin(time * 0.5), v - 0.5) * 9 - time * 2)
    return rgb(
      0.5 + 0.5 * Math.sin(value * Math.PI),
      0.5 + 0.5 * Math.sin(value * Math.PI + 2.1),
      0.5 + 0.5 * Math.sin(value * Math.PI + 4.2),
    )
  }

  function tunnel(x: number, y: number, time: number) {
    const u = (x - width / 2) / height
    const v = (y - height / 2) / height
    const distance = Math.max(0.0001, Math.hypot(u, v))
    const depth = 0.3 / distance + time * 1.5
    const angle = Math.atan2(v, u) / Math.PI + time * 0.1
    const check = (Math.floor(depth * 4) + Math.floor(angle * 8)) & 1
    const light = Math.min(1, distance * 2.2)
    const stripe = 0.5 + 0.5 * Math.sin(depth * 2)
    return check
      ? rgb(light * 0.2, light * (0.5 + stripe * 0.4), light)
      : rgb(light * 0.9, light * 0.25 * stripe, light * 0.6)
  }

  /** The distance from a point to the scene: a torus turning above a floor. */
  function distanceTo(x: number, y: number, z: number) {
    const y1 = y * cosA - z * sinA
    const z1 = y * sinA + z * cosA
    const x2 = x * cosB + z1 * sinB
    const z2 = -x * sinB + z1 * cosB
    const ring = Math.hypot(x2, z2) - 1
    const tube = Math.hypot(ring, y1) - 0.38
    return Math.min(tube, y + 1.3)
  }

  function torus(x: number, y: number, time: number) {
    const u = (x - width / 2) / height
    const v = (height / 2 - y) / height - 0.18
    const length = Math.hypot(u, v, 1.4)
    const dx = u / length
    const dy = v / length
    const dz = 1.4 / length
    let travelled = 0
    let hit = false
    let px = 0
    let py = 0
    let pz = 0
    for (let step = 0; step < 56 && travelled < 12; step++) {
      px = dx * travelled
      py = dy * travelled + 0.9
      pz = dz * travelled - 4.2
      const near = distanceTo(px, py, pz)
      if (near < 0.002) {
        hit = true
        break
      }
      travelled += near
    }
    if (!hit) {
      return rgb(0.03 + v * 0.12, 0.05 + v * 0.18, 0.1 + v * 0.34)
    }
    const e = 0.002
    const nx = distanceTo(px + e, py, pz) - distanceTo(px - e, py, pz)
    const ny = distanceTo(px, py + e, pz) - distanceTo(px, py - e, pz)
    const nz = distanceTo(px, py, pz + e) - distanceTo(px, py, pz - e)
    const n = Math.max(0.000001, Math.hypot(nx, ny, nz))
    const lx = 0.6
    const ly = 0.7
    const lz = -0.4
    const diffuse = Math.max(0, (nx * lx + ny * ly + nz * lz) / n)
    const fog = Math.exp(-travelled * 0.12)
    if (py < -1.29) {
      const check = (Math.floor(px * 1.5) + Math.floor(pz * 1.5 + time)) & 1
      const shade = (check ? 0.55 : 0.2) * (0.4 + diffuse * 0.6) * fog
      return rgb(shade * 0.9, shade * 0.85, shade)
    }
    const hue = Math.atan2(pz, px) + time + yaw
    const specular = diffuse ** 24
    return rgb(
      ((0.5 + 0.5 * Math.sin(hue)) * diffuse + 0.08 + specular) * fog,
      ((0.5 + 0.5 * Math.sin(hue + 2.1)) * diffuse + 0.08 + specular) * fog,
      ((0.5 + 0.5 * Math.sin(hue + 4.2)) * diffuse + 0.12 + specular) * fog,
    )
  }

  function view(frame: Frame) {
    const body = chrome(frame, {
      title: "raymarch",
      tagline: "a shader per cell, sixty frames a second",
      hints,
      right: `${(SCENES[scene] ?? "torus")} · ${frame.fps ? `${frame.fps} fps` : "— fps"}`,
    })
    const [stage, sideRect] = split(body, "columns", [-1, 24], 2)
    width = stage.columns
    height = stage.rows * 2
    const time = frame.time / 1000
    sinA = Math.sin(time * 0.7 + yaw)
    cosA = Math.cos(time * 0.7 + yaw)
    sinB = Math.sin(time * 1.1)
    cosB = Math.cos(time * 1.1)
    const name = SCENES[scene] ?? "torus"
    drawShader(frame, stage, name === "plasma" ? plasma : name === "tunnel" ? tunnel : torus)

    const side = panel(frame, sideRect, " renderer ")
    let y = section(frame, side.x + 1, side.y, side.columns - 2, "scene")
    for (let index = 0; index < SCENES.length; index++) {
      const active = index === scene
      text(frame, side.x + 1, y + index, `${active ? "›" : " "} ${index + 1} ${SCENES[index]}`, raised({
        fg: active ? palette.accent : palette.muted,
        bold: active,
      }), side)
    }
    y += SCENES.length + 2
    text(frame, side.x + 1, y, "resolution", raised({ fg: palette.muted }), side)
    text(frame, side.x + 1, y + 1, `${width} × ${height} px`, raised({ fg: palette.text }), side)
    y += 3
    text(frame, side.x + 1, y, "camera yaw", raised({ fg: palette.muted }), side)
    text(frame, side.x + 1, y + 1, `${(yaw * 180 / Math.PI).toFixed(0)}°`, raised({ fg: palette.text }), side)
    y += 3
    text(frame, side.x + 1, y, `frame rate ${frame.fps || "—"}/s`, raised({ fg: palette.muted }), side)
    drawMeter(frame, { x: side.x + 1, y: y + 1, columns: Math.max(1, side.columns - 2), rows: 1 }, Math.min(1, (frame.fps || 0) / 60), {
      style: raised({ fg: palette.lime }),
      track: raised({ fg: palette.line, dim: true }),
    })
    y += 3
    text(frame, side.x + 1, y, "one function gives each cell", raised({ fg: palette.line }), side)
    text(frame, side.x + 1, y + 1, "a color; the diff sends only", raised({ fg: palette.line }), side)
    text(frame, side.x + 1, y + 2, "the cells that changed.", raised({ fg: palette.line }), side)
  }

  return {
    theme,
    fps: 60,
    mouse: true,
    view,
    keys: (key: Key, frame: Frame) => {
      if (matchesShortcut(key, "tab")) {
        scene = (scene + 1) % SCENES.length
        return true
      }
      if (key.name === "char" && key.text >= "1" && key.text <= "3") {
        scene = Number(key.text) - 1
        return true
      }
      if (key.mouse && key.mouse.action === "press") {
        yaw = (key.mouse.x / Math.max(1, frame.rect.columns)) * Math.PI * 2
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
  title: "Raymarch",
  tagline: "a ray marched torus, a tunnel and plasma",
  hints,
  options: createOptions,
  probe: (app) => {
    app.advance(400)
    app.press("tab")
    app.advance(200)
    app.press("tab")
    app.advance(200)
  },
}

if (import.meta.main) {
  runApp(demo.options())
}
