/** Drives the chat demo against a real Ollama. Not part of `npm run check`. */
import { createTestApp } from "tui"
import { demo } from "../demos/07-chat.ts"

const columns = Number(process.env.SNAP_COLUMNS ?? 110)
const rows = Number(process.env.SNAP_ROWS ?? 32)
const app = createTestApp({ columns, rows, ...demo.options() })
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function pump(until: () => boolean, timeout: number) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    await sleep(50)
    app.advance(16)
    if (until()) {
      return true
    }
  }
  return false
}

const ready = await pump(() => app.screen().some((line) => line.includes("ready")), 8000)
console.log(ready ? "models loaded" : "models did not load")
console.log(app.screen().join("\n"))
if (!ready) {
  process.exit(0)
}

const question = process.argv[2] ?? "In two sentences, what is tui?"
app.focus("message")
app.type(question)
app.press("enter")

let last = ""
let still = 0
for (let step = 0; step < 400; step++) {
  await sleep(100)
  app.advance(16)
  const screen = app.screen().join("\n")
  if (screen === last) {
    still++
    if (still > 20) {
      break
    }
  } else {
    still = 0
    last = screen
  }
  if (!screen.includes("▍")) {
    still++
  }
}

console.log("\n--- after the reply ---\n")
console.log(app.screen().join("\n"))
