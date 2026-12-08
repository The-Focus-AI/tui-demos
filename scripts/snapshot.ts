import { createTestApp } from "tui"
import { demos } from "../demos/registry.ts"

// Keep snapshots deterministic: no network, no local models.
process.env.TUI_DEMO_OFFLINE ??= "1"

const filter = process.argv[2] ?? ""
const columns = Number(process.env.SNAP_COLUMNS ?? 100)
const rows = Number(process.env.SNAP_ROWS ?? 30)
const quiet = process.env.SNAP_QUIET === "1"
let failed = 0

for (const entry of demos) {
  const demo = entry.demo
  if (filter && !(demo.title.toLowerCase().includes(filter.toLowerCase()) || entry.file.includes(filter))) {
    continue
  }
  let app
  try {
    app = createTestApp({ columns, rows, ...demo.options() })
    for (let frame = 0; frame < 8; frame++) {
      app.advance(16)
    }
    demo.probe?.(app)
    app.advance(1000)
  } catch (error) {
    failed++
    console.log(`\n## FAIL ${demo.title}\n`)
    console.log(error instanceof Error ? error.stack : String(error))
    continue
  }
  if (quiet) {
    console.log(`${demo.title}: ok`)
    continue
  }
  const lines = app.screen()
  const blank = lines.every((line) => line.trim() === "")
  if (blank) {
    failed++
  }
  console.log(`\n## ${demo.title} — ${demo.tagline} (${columns}x${rows})${blank ? " [BLANK]" : ""}\n`)
  console.log(lines.map((line) => line.replace(/\s+$/, "")).join("\n"))
}

if (failed > 0) {
  process.exitCode = 1
}
