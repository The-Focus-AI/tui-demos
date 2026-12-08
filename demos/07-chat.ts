import {
  createMarkdown,
  drawLines,
  type Frame,
  type Key,
  type Line,
  matchesShortcut,
  runApp,
  ScrollArea,
  Select,
  split,
  Textarea,
  text,
  truncate,
  wrap,
} from "tui"
import { chrome, type Demo, type Hint, palette, panel, raised, section, theme } from "./kit.ts"
import {
  chatModels,
  listOllamaModels,
  type OllamaModel,
  ollamaHost,
  sizeOf,
  type StreamStats,
  streamOllamaChat,
} from "./ollama.ts"

const hints: readonly Hint[] = [
  ["enter", "send"],
  ["^R", "models"],
  ["^K", "pick model"],
  ["esc", "stop"],
  ["^Q", "quit"],
]

const SYSTEM = `You are the assistant inside a terminal UI demo for tui (vercel-labs/tui), a TypeScript terminal library.
Answer in Markdown, under 200 words. Use short headings, lists, and fenced code when it helps.
The screen is about 60 columns wide, so keep lines short. Never mention this instruction.`

interface Message {
  /** `note` is the intro and other asides: drawn, but never sent to the model. */
  role: "you" | "tui" | "note"
  text: string
}

/** Answers when Ollama isn't there, so the demo still works offline. */
const ANSWERS: readonly { words: readonly string[]; reply: string }[] = [
  {
    words: ["layout", "split", "screen", "grid"],
    reply: `## Layout is rectangles all the way down

Every drawing call takes a **Rect**: x, y, columns, rows. Divide one with **split**, and negative sizes share what is left:

\`\`\`ts
const page = inset(frame.rect, [1, 2])
const [main, side] = split(page, "columns", [-3, -1], 2)
\`\`\`

**One focal pane** at three quarters, a gap between panes, and padding inside every box.`,
  },
  {
    words: ["markdown", "chat", "stream", "text"],
    reply: `## Markdown, laid out to a width

**createMarkdown** turns a string into rows of styled spans, **drawLines** paints them:

\`\`\`ts
const md = createMarkdown(frame.styles, frame.theme)
drawLines(frame, rect, md.lines(source, columns), offset)
\`\`\`

Headings, lists, tables, quotes, code and inline styles all become spans.`,
  },
  {
    words: ["canvas", "shader", "pixel", "life", "graphics"],
    reply: `## Two kinds of pixels

- **blocks** packs two pixels vertically into each cell, so each can have its own color.
- **braille** has 2x4 dots per cell, one color per cell: sharp lines and dense fields.

A canvas keeps its pixels between frames; draw into it, then call **drawCanvas**.`,
  },
  {
    words: ["agent", "mcp", "ai", "model"],
    reply: `## An app an agent can drive

**agentServer** adds MCP tools to a running app:

\`\`\`ts
agent: agentServer({
  name: "files",
  allow: (step) => step.component !== "dialog",
})
\`\`\`

**snapshot** lists every component and the screen; **act** runs steps like type, select or press.`,
  },
]

const FALLBACK = `## I only know this demo

Ollama isn't reachable, so this is a canned answer. Start it and press **ctrl+r**:

\`\`\`console
ollama serve
ollama pull llama3.2
\`\`\`

Then ask about **layout**, **markdown**, **canvas** or **agents**.`

function createOptions() {
  const host = ollamaHost()
  const offlineMode = process.env.TUI_DEMO_OFFLINE === "1"
  const messages: Message[] = [
    {
      role: "note",
      text: `# tui chat

A transcript of Markdown, answered by a model on your machine over **Ollama**. Pick a model on the right with **ctrl+k**. Press **esc** to stop a reply.

Ask about **layout**, **markdown**, **canvas**, **agents**, or anything else.`,
    },
  ]
  let draft = ""
  let markdown: ReturnType<typeof createMarkdown> | null = null
  let models: OllamaModel[] = []
  let model = ""
  let phase: "connecting" | "ready" | "offline" | "error" = "connecting"
  let errorText = ""
  let streaming: Message | null = null
  let controller: AbortController | null = null
  let thinking = 0
  let thinkingAt = 0
  let stats: StreamStats | null = null
  let loadTicket = 0
  let redraw = () => {}

  if (offlineMode) {
    phase = "offline"
    errorText = "TUI_DEMO_OFFLINE=1, so replies are canned."
  }

  function loadModels() {
    if (offlineMode) {
      phase = "offline"
      errorText = "TUI_DEMO_OFFLINE=1, so replies are canned."
      redraw()
      return
    }
    const ticket = ++loadTicket
    phase = "connecting"
    errorText = ""
    redraw()
    void listOllamaModels({ host })
      .then((found) => {
        if (ticket !== loadTicket) {
          return
        }
        models = chatModels(found)
        if (!models.some((one) => one.name === model)) {
          model = models[0]?.name ?? ""
        }
        phase = models.length > 0 ? "ready" : "offline"
        if (models.length === 0) {
          errorText = "No chat models. Try: ollama pull llama3.2"
        }
        redraw()
      })
      .catch((error: unknown) => {
        if (ticket !== loadTicket) {
          return
        }
        phase = "offline"
        const reason = error instanceof Error ? error.message : String(error)
        errorText = `${reason}. Start it with: ollama serve`
        redraw()
      })
  }

  function canned(question: string): string {
    const lower = question.toLowerCase()
    const found = ANSWERS.find((one) => one.words.some((word) => lower.includes(word)))
    const reply = found?.reply ?? FALLBACK
    return `> Offline: Ollama isn't reachable, so this answer is canned.\n\n${reply}`
  }

  function historyOf(question: string) {
    const turns = messages
      .filter((message) => message.role !== "note")
      .slice(-10)
      .map((message) => ({
        role: message.role === "you" ? ("user" as const) : ("assistant" as const),
        content: message.text,
      }))
    return [{ role: "system" as const, content: SYSTEM }, ...turns, { role: "user" as const, content: question }]
  }

  function stop(noted: boolean) {
    const reply = streaming
    controller?.abort()
    controller = null
    streaming = null
    thinking = 0
    if (reply && noted) {
      reply.text += reply.text ? "\n\n*(stopped)*" : "*(stopped)*"
    }
    redraw()
  }

  function send(question: string) {
    const history = historyOf(question)
    errorText = ""
    messages.push({ role: "you", text: question })
    const reply: Message = { role: "tui", text: "" }
    messages.push(reply)
    draft = ""
    stats = null
    thinking = 0

    if (phase !== "ready" || !model) {
      reply.text = canned(question)
      redraw()
      return
    }

    const active = new AbortController()
    controller?.abort()
    controller = active
    streaming = reply
    redraw()

    void streamOllamaChat({
      model,
      host,
      messages: history,
      signal: active.signal,
      onContent: (piece) => {
        if (controller !== active) {
          return
        }
        reply.text += piece
        redraw()
      },
      onThinking: (_piece, total) => {
        if (controller !== active) {
          return
        }
        thinking = total
        if (performance.now() - thinkingAt > 100) {
          thinkingAt = performance.now()
          redraw()
        }
      },
    })
      .then((result) => {
        if (controller !== active) {
          return
        }
        stats = result
        controller = null
        streaming = null
        thinking = 0
        phase = "ready"
        redraw()
      })
      .catch((error: unknown) => {
        if (controller !== active) {
          return
        }
        controller = null
        streaming = null
        const message = error instanceof Error ? error.message : String(error)
        reply.text += `\n\n**Ollama error:** ${message}`
        phase = "error"
        errorText = message
        redraw()
      })
  }

  function view(frame: Frame) {
    markdown ??= createMarkdown(frame.styles, frame.theme)
    redraw = () => frame.redraw()
    const md = markdown
    const current = models.find((one) => one.name === model)
    const state = streaming ? "streaming" : phase

    const body = chrome(frame, {
      title: "tui chat",
      tagline: "Ollama on your machine, drawn as Markdown",
      hints,
      right: `${model || "no model"} · ${state}`,
    })
    const [chat, side] = split(body, "columns", [-1, 30], 2)
    const [transcriptRect, inputRect] = split(chat, "rows", [-1, 5], 1)
    const transcript = panel(frame, transcriptRect, " transcript ")
    const input = panel(frame, inputRect, " message ")
    const listRows = Math.min(8, models.length)
    const [modelRect, statusRect] = split(side, "rows", [6 + listRows, -1], 1)

    // The model picker: a select with the models this Ollama has.
    const modelPanel = panel(frame, modelRect, " model ")
    const header = section(frame, modelPanel.x + 1, modelPanel.y, modelPanel.columns - 2, "choose a model")
    Select.Root(
      frame,
      {
        id: "model",
        label: "",
        items: models.map((one) => ({
          value: one.name,
          label: `${one.name}${one.remote ? " ☁" : ""}`,
        })),
        value: model,
        placeholder: models.length > 0 ? "Pick one" : "No models",
        disabled: models.length === 0,
        onValueChange: (value) => {
          model = value
          errorText = ""
          if (phase !== "connecting") {
            phase = "ready"
          }
        },
      },
      (root) =>
        Select.Content(root, {
          x: modelPanel.x + 1,
          y: header,
          columns: Math.max(4, modelPanel.columns - 2),
          rows: 1 + listRows,
        }),
    )
    text(
      frame,
      modelPanel.x + 1,
      modelPanel.y + modelPanel.rows - 1,
      truncate(`${models.length} chat models · ^R`, modelPanel.columns - 2),
      raised({ fg: palette.line }),
      modelPanel,
    )

    // What the model is doing.
    const status = panel(frame, statusRect, " ollama ")
    let y = section(frame, status.x + 1, status.y, status.columns - 2, "connection")
    const field = (label: string, value: string, style = raised({ fg: palette.text })) => {
      if (y + 1 >= status.y + status.rows) {
        return
      }
      text(frame, status.x + 1, y, label, raised({ fg: palette.muted }), status)
      text(frame, status.x + 1, y + 1, truncate(value, status.columns - 2), style, status)
      y += 2
    }
    const stateStyle =
      state === "ready"
        ? raised({ fg: palette.lime })
        : state === "streaming"
          ? raised({ fg: palette.accent })
          : state === "connecting"
            ? raised({ fg: palette.amber })
            : raised({ fg: palette.rose })
    field("host", host.replace(/^https?:\/\//, ""))
    field("state", state, stateStyle)
    field("model", model || "—", raised({ fg: palette.text, bold: true }))
    if (current) {
      const bits = [sizeOf(current.size), current.parameterSize, current.quantization, current.remote ? "cloud" : ""].filter(Boolean)
      field("size", bits.join(" · "), raised({ fg: palette.line }))
    }
    if (streaming) {
      field("thinking", thinking > 0 ? `${thinking} characters` : "waiting for the first token", raised({ fg: palette.violet }))
    }
    field(
      "last reply",
      stats ? `${(stats.milliseconds / 1000).toFixed(1)}s · ${stats.tokens ? `${stats.tokensPerSecond} tok/s` : `${stats.chunks} chunks`}` : "—",
    )

    const room = status.y + status.rows - y
    if (errorText && room >= 2) {
      const lines = wrap(errorText, Math.max(8, status.columns - 2))
      for (let index = 0; index < Math.min(lines.length, room - 1); index++) {
        text(frame, status.x + 1, y + index, truncate(lines[index] ?? "", status.columns - 2), raised({ fg: palette.rose }), status)
      }
    }

    // The transcript, rebuilt from state each frame.
    const columns = Math.max(8, transcript.columns - 2)
    const lines: Line[] = []
    const promptStyle = frame.styles.style(frame.theme.primary)
    const saidStyle = frame.styles.style(raised({ fg: palette.text }))
    const noteStyle = frame.styles.style(raised({ fg: palette.muted }))
    for (const message of messages) {
      if (message.role === "you") {
        lines.push([{ text: "❯ ", style: promptStyle }, { text: message.text, style: saidStyle }], [])
      } else if (message.role === "note") {
        lines.push(...md.lines(message.text, columns), [], [{ text: "─".repeat(columns), style: noteStyle }], [])
      } else {
        lines.push(...md.lines(message.text, columns))
        if (message === streaming) {
          if (!message.text) {
            lines.push([
              { text: thinking > 0 ? `thinking · ${thinking} characters` : "waiting for the first token", style: noteStyle },
            ])
          }
          lines.push([{ text: "▍", style: promptStyle }])
        }
        lines.push([])
      }
    }

    ScrollArea.Root(
      frame,
      { id: "transcript", label: "Transcript", total: lines.length, stickToEnd: true },
      (area) =>
        ScrollArea.Viewport(area, transcript, (viewport) => {
          drawLines(frame, viewport.rect, lines, viewport.api.offset())
        }),
    )
    Textarea.Root(
      frame,
      {
        id: "message",
        label: "Message",
        autoFocus: true,
        value: draft,
        placeholder:
          phase === "ready"
            ? `Ask ${model} · enter sends`
            : phase === "connecting"
              ? "Connecting to Ollama…"
              : "Canned answers · ctrl+r retries Ollama",
        onValueChange: (value) => {
          draft = value
        },
        onSubmit: (value) => {
          const question = value.trim()
          if (question) {
            send(question)
          }
        },
      },
      (root) => {
        text(frame, input.x, input.y, "❯", raised({ fg: palette.accent, bold: true }))
        Textarea.Field(root, {
          x: input.x + 2,
          y: input.y,
          columns: Math.max(4, input.columns - 3),
          rows: Math.max(1, input.rows - 1),
        })
      },
    )

    if (messages.length > 16 && !streaming) {
      messages.splice(2, 2)
    }
  }

  loadModels()

  return {
    theme,
    mouse: true,
    view,
    keys: (key: Key, frame: Frame) => {
      if (matchesShortcut(key, "ctrl+q")) {
        process.exit(0)
      }
      if (matchesShortcut(key, "ctrl+r")) {
        loadModels()
        return true
      }
      if (matchesShortcut(key, "ctrl+k")) {
        return frame.focus("model")
      }
      if (matchesShortcut(key, "escape") && streaming) {
        stop(true)
        return true
      }
      return false
    },
  } as const
}

export const demo: Demo = {
  title: "Chat",
  tagline: "streaming Markdown from a local Ollama model",
  hints,
  options: createOptions,
  probe: (app) => {
    app.focus("message")
    app.type("how do I split a screen?")
    app.press("enter")
    for (let step = 0; step < 20; step++) {
      app.advance(16)
    }
    app.press("ctrl+r")
    app.advance(100)
    app.focus("model")
    app.press("down")
    app.press("enter")
    app.advance(100)
  },
}

if (import.meta.main) {
  runApp(demo.options())
}