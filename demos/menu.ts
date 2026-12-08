import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { Listbox, type Frame, type Key, matchesShortcut, runApp, split, text, truncate } from "tui"
import { chrome, type Hint, palette, panel, raised, section, theme } from "./kit.ts"
import { demos } from "./registry.ts"

const hints: readonly Hint[] = [
  ["↑↓", "choose"],
  ["enter", "run it"],
  ["ctrl+q", "quit"],
]

export interface MenuState {
  picked: string
  select: (index: number) => void
  run: () => void
}

/** Draws the launcher. Kept separate from the loop so a test can drive it. */
export function menuView(frame: Frame, state: MenuState) {
  const body = chrome(frame, {
    title: "tui demos",
    tagline: `${demos.length} small apps, one library`,
    hints,
    right: `tui 0.4.1 · node ${process.versions.node}`,
  })
  const [listRect, previewRect] = split(body, "columns", [30, -1], 2)
  const list = panel(frame, listRect, " choose ")
  const current = Math.max(0, demos.findIndex((entry) => entry.demo.title === state.picked))

  Listbox.Root(
    frame,
    {
      id: "demos",
      label: "Demos",
      items: demos.map((entry, index) => ({
        value: entry.demo.title,
        label: `${String(index + 1).padStart(2, "0")}  ${entry.demo.title}`,
      })),
      defaultHighlighted: demos[current]?.demo.title ?? "",
      defaultValue: demos[current]?.demo.title ?? "",
      autoFocus: true,
      loop: true,
      activation: "manual",
      onHighlight: (value, details) => {
        if (details.source !== "programmatic") {
          const index = demos.findIndex((entry) => entry.demo.title === value)
          if (index >= 0) {
            state.select(index)
          }
        }
      },
      onValueChange: (value) => {
        if (value) {
          state.run()
        }
      },
    },
    (root) => Listbox.Content(root, list),
  )

  const entry = demos[current]
  const preview = panel(frame, previewRect, entry ? ` ${entry.demo.title.toLowerCase()} ` : " preview ")
  if (!entry) {
    text(frame, preview.x + 2, preview.y + 1, "No demo selected.", raised({ fg: palette.muted }), preview)
    return
  }
  let y = preview.y + 1
  text(frame, preview.x + 2, y, entry.demo.title, raised({ fg: palette.accent, bold: true }), preview)
  y += 2
  text(frame, preview.x + 2, y, entry.demo.tagline, raised({ fg: palette.text }), preview)
  y += 2
  text(frame, preview.x + 2, y, truncate(entry.file, Math.max(4, preview.columns - 4)), raised({ fg: palette.line }), preview)

  y += 2
  y = section(frame, preview.x + 2, y, preview.columns - 4, "keys")
  for (const [key, label] of entry.demo.hints) {
    text(frame, preview.x + 2, y, key, raised({ fg: palette.violet, bold: true }), preview)
    text(frame, preview.x + 18, y, label, raised({ fg: palette.muted }), preview)
    y++
  }

  y += 1
  text(frame, preview.x + 2, y, "enter runs the demo here, then comes back.", raised({ fg: palette.line }), preview)
  const rows = preview.y + preview.rows - 2
  if (rows > y + 1) {
    text(frame, preview.x + 2, rows, "ctrl+c inside a demo quits this menu too.", raised({ fg: palette.line }), preview)
  }
}

async function main() {
  let picked = demos[0]?.demo.title ?? ""

  while (true) {
    let app: ReturnType<typeof runApp> | null = null
    let chosen = ""
    app = runApp({
      theme,
      mouse: true,
      view: (frame: Frame) =>
        menuView(frame, {
          picked,
          select: (index) => {
            picked = demos[index]?.demo.title ?? picked
          },
          run: () => {
            chosen = picked
            app?.stop()
          },
        }),
      keys: (key: Key) => {
        if (matchesShortcut(key, "ctrl+q") || matchesShortcut(key, "escape")) {
          process.exit(0)
        }
        return false
      },
    })
    await app.done()

    const entry = demos.find((one) => one.demo.title === chosen)
    if (!entry) {
      return
    }
    const file = fileURLToPath(new URL(entry.file, import.meta.url))
    const result = spawnSync(process.execPath, [file], { stdio: "inherit" })
    if (result.error) {
      console.error(result.error.message)
    }
  }
}

if (import.meta.main) {
  await main()
}
