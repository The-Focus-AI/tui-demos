import {
  drawMeter,
  type Frame,
  matchesShortcut,
  runApp,
  split,
  text,
  truncate,
  type Key,
} from "tui"
import { chrome, type Demo, panel, palette, raised, section, theme, type Hint } from "./kit.ts"

interface Heard {
  at: number
  name: string
  text: string
  base: string
  ctrl: boolean
  alt: boolean
  shift: boolean
  event: string
  alone: boolean
  mouse: string
}

const hints: readonly Hint[] = [
  ["any key", "inspect"],
  ["click/drag", "mouse events"],
  ["ctrl+q", "quit"],
]

function createOptions() {
  const events: Heard[] = []
  let total = 0
  let last: Heard | null = null
  let started = 0
  let counted = 0
  let printable = 0

  function hear(frame: Frame, key: Key) {
    if (started === 0) {
      started = frame.time
    }
    counted++
    if (key.name === "char" && !key.ctrl && !key.alt) {
      printable++
    }
    const mouse =
      key.mouse === undefined
        ? ""
        : `${key.mouse.action}${key.mouse.button ? ` ${key.mouse.button}` : ""} @ ${key.mouse.x},${key.mouse.y}`
    last = {
      at: frame.time,
      name: key.name,
      text: key.text,
      base: key.base,
      ctrl: key.ctrl,
      alt: key.alt,
      shift: key.shift,
      event: key.event,
      alone: key.alone,
      mouse,
    }
    events.unshift(last)
    if (events.length > 14) {
      events.length = 14
    }
  }

  function view(frame: Frame) {
    const body = chrome(frame, {
      title: "key lab",
      tagline: "every key, paste and mouse report tui receives",
      hints,
      right: `${total} events · ${frame.fps ? `${frame.fps} fps` : "on demand"}`,
    })
    const [left, right] = split(body, "columns", [-1, -1], 2)

    const card = panel(frame, left, " last key ")
    const detail = section(frame, card.x + 1, card.y, card.columns - 2, "name · base · text")
    const shown = last
    const glyph = shown === null ? "?" : shown.name === "char" ? shown.text || " " : shown.name
    text(
      frame,
      card.x + 2,
      detail,
      truncate(glyph, Math.max(1, card.columns - 4)),
      raised({ fg: palette.accent, bold: true }),
    )
    let row = detail + 2
    const field = (label: string, value: string, style = raised({ fg: palette.text })) => {
      if (row >= card.y + card.rows) {
        return
      }
      text(frame, card.x + 2, row, label.padEnd(10), raised({ fg: palette.muted }), card)
      text(frame, card.x + 13, row, truncate(value || "–", Math.max(1, card.columns - 14)), style, card)
      row++
    }
    field("name", shown?.name ?? "")
    field("base", shown?.base ?? "")
    field("text", shown === null ? "" : JSON.stringify(shown.text), raised({ fg: palette.violet }))
    field(
      "modifiers",
      shown === null ? "" : [shown.ctrl && "ctrl", shown.alt && "alt", shown.shift && "shift"].filter(Boolean).join(" ") || "none",
    )
    field("event", shown?.event ?? "")
    field("alone", shown === null ? "" : shown.alone ? "yes (not inside a paste)" : "no")
    field("mouse", shown?.mouse ?? "", raised({ fg: palette.azure }))
    field("when", shown === null ? "" : `${(shown.at / 1000).toFixed(2)}s`)

    row = Math.max(row, card.y + card.rows - 4)
    text(frame, card.x + 2, row, "printable share", raised({ fg: palette.muted }), card)
    drawMeter(frame, { x: card.x + 2, y: row + 1, columns: Math.max(1, card.columns - 4), rows: 1 }, counted ? printable / counted : 0, {
      style: raised({ fg: palette.lime }),
      track: raised({ fg: palette.line, dim: true }),
    })
    text(frame, card.x + 2, row + 2, `${printable} of ${counted} keys were text`, raised({ fg: palette.muted }), card)

    const stream = panel(frame, right, " event stream ")
    const rule = section(frame, stream.x + 1, stream.y, stream.columns - 2, "newest first")
    if (events.length === 0) {
      text(frame, stream.x + 2, rule, "Press something to see how tui reads it.", raised({ fg: palette.muted }))
      text(frame, stream.x + 2, rule + 2, "Single keys, chords, pasted text and mouse reports", raised({ fg: palette.muted }))
      text(frame, stream.x + 2, rule + 3, "all arrive as one Key object.", raised({ fg: palette.muted }))
    }
    for (let index = 0; index < events.length && rule + index < stream.y + stream.rows; index++) {
      const event = events[index]
      if (!event) {
        continue
      }
      const y = rule + index
      const number = String(total - index).padStart(4, "0")
      text(frame, stream.x + 1, y, number, raised({ fg: palette.line }), stream)
      const label =
        event.name === "char"
          ? JSON.stringify(event.text)
          : event.name === "paste"
            ? `paste ${JSON.stringify(event.text.slice(0, 12))}`
            : event.name
      const chord = [event.ctrl && "c", event.alt && "a", event.shift && "s"].filter(Boolean).join("+")
      text(frame, stream.x + 6, y, truncate(label, 24), raised({ fg: event.name === "mouse" ? palette.azure : palette.text }), stream)
      text(frame, stream.x + 31, y, truncate(chord || "", 8), raised({ fg: palette.violet }), stream)
      text(frame, stream.x + 40, y, event.mouse, raised({ fg: palette.muted }), stream)
    }
  }

  return {
    theme,
    mouse: true,
    view,
    keys: (key: Key, frame: Frame) => {
      total++
      hear(frame, key)
      frame.redraw()
      if (matchesShortcut(key, "ctrl+q")) {
        process.exit(0)
      }
      return false
    },
  } as const
}

export const demo: Demo = {
  title: "Key lab",
  tagline: "inspect every key, paste and mouse report",
  hints,
  options: createOptions,
  probe: (app) => {
    app.press("a")
    app.press("space")
    app.press("ctrl+k")
    app.press("escape")
    app.click(6, 6)
  },
}

if (import.meta.main) {
  runApp(demo.options())
}
