import {
  type AppOptions,
  type Border,
  drawBox,
  type Frame,
  inset,
  mergeStyles,
  paint,
  type Rect,
  split,
  type StyleInput,
  text,
  type Theme,
  defaultTheme,
} from "tui"

/** Deep night palette: one accent, status colors only where they mean something. */
export const palette = {
  bg: "#0a0d16",
  raised: "#141a28",
  overlay: "#1e2637",
  line: "#2c3448",
  text: "#e2e8f5",
  muted: "#8492ad",
  accent: "#5ee0ff",
  violet: "#b18cff",
  lime: "#8ee98a",
  amber: "#ffcf6b",
  rose: "#ff7a90",
  azure: "#6aa9ff",
} as const

/** The three surfaces an app draws on. */
export const surface = {
  background: { bg: palette.bg, fg: palette.text },
  raised: { bg: palette.raised, fg: palette.text },
  overlay: { bg: palette.overlay, fg: palette.text },
} satisfies Record<string, StyleInput>

/** The app theme every demo runs with. */
export const theme: Theme = {
  ...defaultTheme,
  primary: { fg: palette.accent, bold: true },
  success: { fg: palette.lime, bold: true },
  destructive: { fg: palette.rose, bold: true },
  warning: { fg: palette.amber, bold: true },
  info: { fg: palette.azure },
  muted: { fg: palette.muted },
  heading: { fg: palette.text, bold: true },
  code: { fg: palette.violet },
  link: { fg: palette.azure, underline: true },
  match: { fg: palette.bg, bg: palette.amber },
  highlight: { bg: "#234b66", fg: "#ffffff", bold: true },
  selection: { bg: "#1d3c55" },
  selected: { fg: palette.accent, bold: true },
  border: { fg: palette.line },
  focusBorder: { fg: palette.accent },
  hover: { bg: palette.overlay },
  active: { bg: "#234b66", fg: "#ffffff" },
  disabled: { fg: "#4a5568" },
  surface: { bg: palette.raised },
}

/** A style drawn on the page background. */
export function ink(style: StyleInput = {}) {
  return mergeStyles(surface.background, style)
}

/** A style drawn on a raised panel. */
export function raised(style: StyleInput = {}) {
  return mergeStyles(surface.raised, style)
}

/** A style drawn on an overlay (dialog, menu). */
export function overlay(style: StyleInput = {}) {
  return mergeStyles(surface.overlay, style)
}

export type Hint = readonly [key: string, label: string]

/** What the test harness can do to an app. `createTestApp` returns this. */
export interface ProbeApp {
  press(key: string): void
  input(data: string): void
  type(text: string): void
  click(x: number, y: number): void
  wheel(x: number, y: number, direction: "up" | "down"): void
  advance(ms: number): void
  resize(columns: number, rows: number): void
  focus(id: string): boolean
  focused(): string
  screen(): string[]
  find(text: string): { x: number; y: number } | null
}

/** Every demo module exports one of these. */
export interface Demo {
  /** Shown in the menu and the snapshot header. */
  title: string
  /** One line explaining the demo. */
  tagline: string
  /** The keys line shown in the footer. */
  hints: readonly Hint[]
  /** A fresh set of app options, so a test can build the same demo. */
  options: () => AppOptions
  /** Keys pressed by the snapshot script, to prove interaction works. */
  probe?: (app: ProbeApp) => void
}

/** Paints the page, draws a header, a rule, and a footer of key hints. Returns the body rect. */
export function chrome(
  frame: Frame,
  options: { title: string; tagline?: string; hints?: readonly Hint[]; right?: string },
): Rect {
  paint(frame, frame.rect, surface.background)
  const [head, rule, body, foot] = split(frame.rect, "rows", [1, 1, -1, 1])

  let x = text(frame, 2, head.y, options.title, ink({ fg: palette.accent, bold: true }))
  if (options.tagline) {
    x = text(frame, x + 2, head.y, options.tagline, ink({ fg: palette.muted }))
  }
  if (options.right) {
    const width = options.right.length
    text(frame, Math.max(x + 2, head.columns - width - 2), head.y, options.right, ink({ fg: palette.muted }))
  }
  text(frame, 2, rule.y, "─".repeat(Math.max(0, rule.columns - 4)), ink({ fg: palette.line, dim: true }))
  hints(frame, foot, options.hints ?? [])
  return inset(body, [0, 2])
}

/** A row of `key label · key label` hints. */
export function hints(frame: Frame, rect: Rect, entries: readonly Hint[]) {
  let x = rect.x
  for (const [key, label] of entries) {
    if (x >= rect.x + rect.columns) {
      return
    }
    x = text(frame, x, rect.y, key, ink({ fg: palette.accent }), rect)
    x = text(frame, x + 1, rect.y, label, ink({ fg: palette.muted }), rect)
    x = text(frame, x, rect.y, "  ·  ", ink({ fg: palette.line }), rect)
    x += 1
  }
}

/** Paints a raised panel, borders it, and returns the rect inside the border. */
export function panel(
  frame: Frame,
  rect: Rect,
  title?: string,
  options?: { border?: Border; style?: StyleInput },
): Rect {
  paint(frame, rect, options?.style ?? surface.raised)
  const base = options?.style ?? surface.raised
  return drawBox(frame.cells, rect, {
    border: options?.border ?? "rounded",
    title,
    style: frame.styles.style(mergeStyles(base, { fg: palette.line })),
    titleStyle: frame.styles.style(mergeStyles(base, { fg: palette.muted, bold: true })),
  })
}

/** A small muted label with a rule under it, inside a panel. Returns the row below the rule. */
export function section(frame: Frame, x: number, y: number, columns: number, label: string): number {
  text(frame, x, y, label.toUpperCase(), raised({ fg: palette.muted, bold: true }))
  text(frame, x, y + 1, "─".repeat(Math.max(0, columns)), raised({ fg: palette.line, dim: true }))
  return y + 2
}

/** A `0xrrggbb` color as a `#rrggbb` style color. */
export function hex(color: number): `#${string}` {
  return `#${color.toString(16).padStart(6, "0")}`
}

/** A `0xrrggbb` color from three channels, each 0 to 1. */
export function rgbOf(red: number, green: number, blue: number): number {
  const channel = (value: number) => Math.max(0, Math.min(255, Math.round(value * 255)))
  return (channel(red) << 16) | (channel(green) << 8) | channel(blue)
}

/** A `0xrrggbb` color from hue 0 to 1, saturation and value 0 to 1. */
export function hsv(hue: number, saturation = 1, value = 1): number {
  const h = ((hue % 1) + 1) % 1
  const sector = Math.floor(h * 6)
  const at = h * 6 - sector
  const p = value * (1 - saturation)
  const q = value * (1 - at * saturation)
  const t = value * (1 - (1 - at) * saturation)
  const [red, green, blue] =
    sector === 0
      ? [value, t, p]
      : sector === 1
        ? [q, value, p]
        : sector === 2
          ? [p, value, t]
          : sector === 3
            ? [p, q, value]
            : sector === 4
              ? [t, p, value]
              : [value, p, q]
  return rgbOf(red, green, blue)
}

/** The number `amount` of the way from `from` to `to`. */
export function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount
}

/** Keeps a number between two ends. */
export function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value))
}

/** Rounds toward zero and reads as an integer with thousands separators. */
export function count(value: number): string {
  return Math.round(value).toLocaleString("en-US")
}

/** A deterministic generator: the same demo every run. */
export function createRandom(seed: number) {
  let state = seed >>> 0
  return function random(): number {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}
