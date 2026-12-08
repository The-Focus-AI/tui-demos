import type { Demo } from "./kit.ts"
import { demo as keys } from "./01-keys.ts"
import { demo as widgets } from "./02-widgets.ts"
import { demo as life } from "./03-life.ts"
import { demo as fireworks } from "./04-fireworks.ts"
import { demo as raymarch } from "./05-raymarch.ts"
import { demo as vault } from "./06-vault.ts"
import { demo as chat } from "./07-chat.ts"
import { demo as dashboard } from "./08-dashboard.ts"
import { demo as motion } from "./09-motion.ts"
import { demo as finder } from "./10-finder.ts"
import { demo as fractal } from "./11-fractal.ts"

/** A demo and the file that runs it. */
export interface DemoEntry {
  file: string
  demo: Demo
}

export const demos: readonly DemoEntry[] = [
  { file: "01-keys.ts", demo: keys },
  { file: "02-widgets.ts", demo: widgets },
  { file: "03-life.ts", demo: life },
  { file: "04-fireworks.ts", demo: fireworks },
  { file: "05-raymarch.ts", demo: raymarch },
  { file: "06-vault.ts", demo: vault },
  { file: "07-chat.ts", demo: chat },
  { file: "08-dashboard.ts", demo: dashboard },
  { file: "09-motion.ts", demo: motion },
  { file: "10-finder.ts", demo: finder },
  { file: "11-fractal.ts", demo: fractal },
]
