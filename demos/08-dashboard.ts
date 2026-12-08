import {
  createChart,
  drawMeter,
  drawSparkline,
  type Frame,
  type Key,
  matchesShortcut,
  runApp,
  split,
  text,
  truncate,
} from "tui"
import {
  chrome,
  type Demo,
  type Hint,
  createRandom,
  hsv,
  palette,
  panel,
  raised,
  section,
  theme,
} from "./kit.ts"

const hints: readonly Hint[] = [
  ["space", "pause"],
  ["c", "clear"],
  ["q", "quit"],
]

const PATHS = [
  "/api/deploys",
  "/api/regions",
  "/api/metrics",
  "/",
  "/login",
  "/api/search?q=tui",
  "/assets/app.js",
  "/api/previews",
  "/favicon.ico",
]

const REGIONS = [
  { name: "iad1", base: 18, share: 0.34 },
  { name: "sfo1", base: 42, share: 0.24 },
  { name: "fra1", base: 61, share: 0.18 },
  { name: "syd1", base: 108, share: 0.13 },
  { name: "hnd1", base: 96, share: 0.11 },
]

interface Hit {
  at: number
  method: string
  path: string
  status: number
  ms: number
  region: string
}

function createOptions() {
  const random = createRandom(31337)
  const chart = createChart()
  const hits: Hit[] = []
  const history = { requests: [] as number[], latency: [] as number[], errors: [] as number[] }
  let sinceSample = 0
  let sinceHistory = 0
  let sinceHit = 0
  let paused = false
  let total = 0
  let rps = 0
  let p95 = 0
  let errorRate = 0

  function sample(clock: number) {
    const recent = hits.filter((hit) => clock - hit.at < 1000)
    rps = recent.length
    errorRate = recent.length ? recent.filter((hit) => hit.status >= 500).length / recent.length : 0
    const sorted = recent.map((hit) => hit.ms).sort((a, b) => a - b)
    p95 = sorted.length ? (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0) : 0
  }

  function addHit(clock: number) {
    const roll = random()
    const status = roll < 0.82 ? 200 : roll < 0.92 ? 304 : roll < 0.985 ? 404 : 500
    const region = REGIONS[Math.floor(random() * REGIONS.length)] ?? { name: "iad1", base: 20, share: 1 }
    const ms = Math.round(region.base * (0.6 + random() * 1.1) + (status >= 500 ? 240 : 0))
    hits.push({
      at: clock,
      method: random() < 0.15 ? "POST" : "GET",
      path: PATHS[Math.floor(random() * PATHS.length)] ?? "/",
      status,
      ms,
      region: region.name,
    })
    total++
    if (hits.length > 400) {
      hits.splice(0, hits.length - 400)
    }
  }

  function view(frame: Frame) {
    const body = chrome(frame, {
      title: "observatory",
      tagline: "live metrics drawn from one ring of simulated requests",
      hints,
      right: `${paused ? "paused" : "live"} · ${total.toLocaleString("en-US")} requests`,
    })

    if (!paused) {
      sinceHit += frame.delta
      while (sinceHit > 90) {
        sinceHit -= 90
        addHit(frame.time)
      }
    }
    sinceSample += frame.delta
    if (sinceSample > 500) {
      sinceSample = 0
      sample(frame.time)
    }
    sinceHistory += frame.delta
    if (sinceHistory > 400) {
      sinceHistory = 0
      history.requests.push(rps)
      history.latency.push(p95)
      history.errors.push(errorRate * 100)
      for (const series of [history.requests, history.latency, history.errors]) {
        if (series.length > 120) {
          series.shift()
        }
      }
    }

    const [cards, main, log] = split(body, "rows", [5, -1, 8], 1)

    const cardColumns = Math.max(16, Math.floor((cards.columns - 4) / 3))
    const cardStyle = (color: `#${string}`) => raised({ fg: color })
    const cardsData = [
      {
        label: "REQUESTS / S",
        value: String(rps),
        note: `${(rps * 60).toLocaleString("en-US")}/min`,
        style: cardStyle(palette.azure),
        values: history.requests,
      },
      {
        label: "P95 LATENCY",
        value: `${Math.round(p95)}ms`,
        note: p95 > 240 ? "above the 240ms budget" : "within budget",
        style: cardStyle(p95 > 240 ? palette.amber : palette.lime),
        values: history.latency,
      },
      {
        label: "ERROR RATE",
        value: `${(errorRate * 100).toFixed(2)}%`,
        note: errorRate > 0.02 ? "checking the logs" : "all green",
        style: cardStyle(errorRate > 0.02 ? palette.rose : palette.lime),
        values: history.errors,
      },
    ]
    cardsData.forEach((card, index) => {
      const rect = {
        x: cards.x + index * (cardColumns + 2),
        y: cards.y,
        columns: Math.min(cardColumns, cards.x + cards.columns - (cards.x + index * (cardColumns + 2))),
        rows: cards.rows,
      }
      if (rect.columns < 12) {
        return
      }
      const inside = panel(frame, rect, ` ${card.label.toLowerCase()} `)
      text(frame, inside.x + 1, inside.y, truncate(card.value, inside.columns - 2), raised({ fg: card.style.fg, bold: true }), inside)
      text(frame, inside.x + 1, inside.y + 1, truncate(card.note, inside.columns - 2), raised({ fg: palette.muted }), inside)
      drawSparkline(frame, { x: inside.x + 1, y: inside.y + 2, columns: Math.max(1, inside.columns - 2), rows: 1 }, card.values, {
        min: 0,
        max: Math.max(1, ...card.values),
        style: raised({ fg: card.style.fg }),
      })
    })

    const [chartRect, regionsRect] = split(main, "columns", [-1, 32], 2)
    const chartInside = panel(frame, chartRect, " requests/s · errors×2 ")
    const series = [
      { values: history.requests, style: { fg: palette.accent } },
      { values: history.errors.map((value) => value * 2), style: { fg: palette.rose } },
    ]
    chart.draw(frame, { ...chartInside, x: chartInside.x + 1, columns: Math.max(1, chartInside.columns - 2) }, {
      series,
      min: 0,
      max: Math.max(10, ...history.requests) + 2,
      format: (value) => String(Math.round(value)),
    })

    const regions = panel(frame, regionsRect, " regions ")
    let y = section(frame, regions.x + 1, regions.y, regions.columns - 2, "p95 by edge")
    const meterColumns = Math.max(2, regions.columns - 16)
    REGIONS.forEach((region, index) => {
      const wobble = 1 + Math.sin(frame.time / 900 + index) * 0.18
      const latency = Math.round(region.base * wobble)
      const row = y + index
      text(frame, regions.x + 1, row, region.name, raised({ fg: palette.muted }), regions)
      drawMeter(
        frame,
        { x: regions.x + 7, y: row, columns: meterColumns, rows: 1 },
        Math.min(1, latency / 160),
        {
          style: raised({ fg: hsv(0.55 - Math.min(0.45, latency / 400), 0.5, 0.95) }),
          track: raised({ fg: palette.line, dim: true }),
        },
      )
      text(
        frame,
        regions.x + regions.columns - 3 - String(latency).length,
        row,
        `${latency}`,
        raised({ fg: latency > 90 ? palette.amber : palette.text }),
        regions,
      )
    })

    const logPanel = panel(frame, log, " recent requests ")
    text(frame, logPanel.x + 1, logPanel.y, "AGE   METHOD  PATH", raised({ fg: palette.muted, bold: true }), logPanel)
    text(frame, logPanel.x + 44, logPanel.y, "STATUS  MS    EDGE", raised({ fg: palette.muted, bold: true }), logPanel)
    const shown = Math.max(0, Math.min(logPanel.rows - 1, 5))
    const now = frame.time
    const newest = hits.slice(-shown).reverse()
    for (let index = 0; index < newest.length; index++) {
      const hit = newest[index]
      if (!hit) {
        continue
      }
      const row = logPanel.y + 1 + index
      const age = Math.max(0, (now - hit.at) / 1000)
      text(frame, logPanel.x + 1, row, age < 10 ? `${age.toFixed(1)}s` : `${Math.round(age)}s`, raised({ fg: palette.line }), logPanel)
      text(frame, logPanel.x + 7, row, hit.method, raised({ fg: hit.method === "POST" ? palette.violet : palette.muted }), logPanel)
      text(frame, logPanel.x + 15, row, truncate(hit.path, 28), raised({ fg: palette.text }), logPanel)
      const statusStyle =
        hit.status >= 500 ? raised({ fg: palette.rose }) : hit.status >= 400 ? raised({ fg: palette.amber }) : raised({ fg: palette.lime })
      text(frame, logPanel.x + 44, row, String(hit.status), statusStyle, logPanel)
      text(frame, logPanel.x + 52, row, `${hit.ms}ms`, raised({ fg: palette.muted }), logPanel)
      text(frame, logPanel.x + 59, row, hit.region, raised({ fg: palette.line }), logPanel)
    }
  }

  return {
    theme,
    fps: 20,
    view,
    keys: (key: Key) => {
      if (matchesShortcut(key, "space")) {
        paused = !paused
        return true
      }
      if (matchesShortcut(key, "c")) {
        hits.length = 0
        history.requests.length = 0
        history.latency.length = 0
        history.errors.length = 0
        total = 0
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
  title: "Observatory",
  tagline: "a live metrics dashboard",
  hints,
  options: createOptions,
  probe: (app) => {
    for (let step = 0; step < 120; step++) {
      app.advance(40)
    }
  },
}

if (import.meta.main) {
  runApp(demo.options())
}
