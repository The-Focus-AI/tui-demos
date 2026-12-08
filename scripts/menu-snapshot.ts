import { createTestApp } from "tui"
import { menuView } from "../demos/menu.ts"

let picked = "Key lab"
let ran = ""
const app = createTestApp({
  columns: 100,
  rows: 30,
  view: (frame) =>
    menuView(frame, {
      picked,
      select: (index) => { picked = ["Key lab", "Widget deck", "Petri"][index] ?? picked },
      run: () => { ran = picked },
    }),
})
app.press("down")
app.press("down")
app.press("enter")
console.log(app.screen().join("\n"))
console.log("ran:", ran)
