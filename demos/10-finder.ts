import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import {
  createMarkdown,
  drawLines,
  type Frame,
  Input,
  type Key,
  type Line,
  matchesShortcut,
  runApp,
  ScrollArea,
  split,
  text,
  truncate,
  Tree,
  type TreeItem,
} from "tui"
import { agentServer } from "tui/agent"
import { chrome, type Demo, type Hint, palette, panel, raised, theme } from "./kit.ts"

const hints: readonly Hint[] = [
  ["tab", "focus"],
  ["↑↓ ←→", "walk the tree"],
  ["type", "filter"],
  ["enter", "open"],
  ["ctrl+q", "quit"],
]

const SKIP = new Set(["node_modules", ".git", ".agents", "dist", "build", ".next", ".turbo"])
const MAX_DEPTH = 3
const MAX_ENTRIES = 400
const MAX_BYTES = 400_000

interface Entry {
  path: string
  name: string
  directory: boolean
  size: number
}

function walk(base: string, dir: string, depth: number, entries: Entry[], items: TreeItem[]): number {
  let listing
  try {
    listing = readdirSync(dir, { withFileTypes: true })
  } catch {
    return entries.length
  }
  listing.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) {
      return a.isDirectory() ? -1 : 1
    }
    return a.name.localeCompare(b.name)
  })
  for (const item of listing) {
    if (entries.length >= MAX_ENTRIES) {
      return entries.length
    }
    if (item.name.startsWith(".") && item.name !== ".env.example") {
      continue
    }
    if (SKIP.has(item.name)) {
      continue
    }
    const path = relative(base, join(dir, item.name))
    const directory = item.isDirectory()
    let size = 0
    if (!directory) {
      try {
        size = statSync(join(dir, item.name)).size
      } catch {
        size = 0
      }
    }
    entries.push({ path, name: item.name, directory, size })
    const node: TreeItem = { value: path, label: item.name }
    if (directory && depth < MAX_DEPTH) {
      const children: TreeItem[] = []
      walk(base, join(dir, item.name), depth + 1, entries, children)
      if (children.length > 0) {
        node.children = children
      }
    }
    items.push(node)
  }
  return entries.length
}

function filter(items: readonly TreeItem[], query: string): TreeItem[] {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return [...items]
  }
  const keep = (nodes: readonly TreeItem[]): TreeItem[] => {
    const kept: TreeItem[] = []
    for (const node of nodes) {
      const children = node.children ? keep(node.children) : []
      if (node.label.toLowerCase().includes(needle) || children.length > 0) {
        kept.push({ ...node, children: children.length > 0 ? children : node.children })
      }
    }
    return kept
  }
  return keep(items)
}

function expandedOf(items: readonly TreeItem[]): string[] {
  const open: string[] = []
  const visit = (nodes: readonly TreeItem[]) => {
    for (const node of nodes) {
      if (node.children && node.children.length > 0) {
        open.push(node.value)
        visit(node.children)
      }
    }
  }
  visit(items)
  return open
}

function createOptions() {
  const base = process.cwd()
  const entries: Entry[] = []
  const items: TreeItem[] = []
  walk(base, base, 1, entries, items)
  const files = new Map(entries.map((entry) => [entry.path, entry]))
  const markdownCache = new Map<string, { source: string; lines: Line[]; width: number }>()

  let query = ""
  let expanded = ["demos", "scripts"]
  let highlighted = files.has("README.md") ? "README.md" : (entries[0]?.path ?? "")
  let selected = highlighted
  let markdown: ReturnType<typeof createMarkdown> | null = null

  function source(path: string): { kind: "md" | "text" | "directory" | "binary" | "missing"; body: string } {
    const entry = files.get(path)
    if (!entry) {
      return { kind: "missing", body: "No file selected." }
    }
    if (entry.directory) {
      const inner = entries.filter((one) => one.path.startsWith(`${path}/`) && one.path.split("/").length === path.split("/").length + 1)
      const lines = inner.map((one) => `${one.directory ? "▸" : " "} ${one.name}${one.directory ? "/" : ""}${one.directory ? "" : `  ${(one.size / 1024).toFixed(1)} KB`}`)
      return { kind: "directory", body: lines.join("\n") }
    }
    if (entry.size > MAX_BYTES) {
      return { kind: "binary", body: `${entry.name} is ${(entry.size / 1_000_000).toFixed(1)} MB, larger than this preview reads.` }
    }
    try {
      const body = readFileSync(join(base, path), "utf8")
      if (body.includes("\u0000")) {
        return { kind: "binary", body: `${entry.name} looks like a binary file.` }
      }
      return { kind: /\.(md|mdx)$/i.test(path) ? "md" : "text", body }
    } catch (error) {
      return { kind: "missing", body: error instanceof Error ? error.message : String(error) }
    }
  }

  function view(frame: Frame) {
    markdown ??= createMarkdown(frame.styles, frame.theme)
    const md = markdown
    const body = chrome(frame, {
      title: "finder",
      tagline: "a real directory tree, a Markdown preview, an MCP server",
      hints,
      right: `${entries.length} entries · ${base.split("/").pop() ?? base}`,
    })
    const [treeRect, previewRect] = split(body, "columns", [-1, -2], 2)
    const tree = panel(frame, treeRect, " files ")
    const [filterRow, listRect, countRow] = split(tree, "rows", [1, -1, 1])

    text(frame, filterRow.x, filterRow.y, "/", raised({ fg: palette.accent }))
    Input.Root(
      frame,
      {
        id: "filter",
        label: "Filter files",
        value: query,
        placeholder: "Filter by name",
        onValueChange: (value) => {
          query = value
        },
      },
      (root) => Input.Field(root, { x: filterRow.x + 2, y: filterRow.y, columns: Math.max(4, filterRow.columns - 2), rows: 1 }),
    )

    const visible = filter(items, query)
    const open = query.trim() ? expandedOf(visible) : expanded
    let value = highlighted
    const visibleValues = new Set<string>()
    const collect = (nodes: readonly TreeItem[]) => {
      for (const node of nodes) {
        visibleValues.add(node.value)
        if (node.children) {
          collect(node.children)
        }
      }
    }
    collect(visible)
    if (!visibleValues.has(value)) {
      highlighted = visible[0]?.value ?? ""
      value = highlighted
    }

    Tree.Root(
      frame,
      {
        id: "files",
        label: "Directory",
        items: visible,
        expanded: open,
        highlighted: value,
        onExpandedChange: (next) => {
          expanded = [...next]
        },
        onHighlight: (next) => {
          highlighted = next
        },
        onValueChange: (next) => {
          selected = next
        },
      },
      (root) => Tree.Content(root, listRect),
    )
    text(frame, countRow.x, countRow.y, truncate(query ? `${visible.length} of ${entries.length} match` : `${entries.length} entries`, countRow.columns), raised({ fg: palette.line }))

    const entry = files.get(selected)
    const content = source(selected)
    const preview = panel(frame, previewRect, entry ? ` ${truncate(selected, Math.max(4, previewRect.columns - 24))} ` : " preview ")
    let lines: Line[] = []
    if (content.kind === "md") {
      const cached = markdownCache.get(`${selected}:${preview.columns}`)
      if (cached && cached.source === content.body) {
        lines = cached.lines
      } else {
        lines = md.lines(content.body, preview.columns)
        markdownCache.set(`${selected}:${preview.columns}`, { source: content.body, lines, width: preview.columns })
      }
    } else {
      const style = frame.styles.style(raised({ fg: palette.muted }))
      lines = content.body.split("\n").map((line) => [{ text: line, style }])
    }

    ScrollArea.Root(frame, { id: "preview", label: "Preview", total: lines.length }, (area) =>
      ScrollArea.Viewport(area, preview, (viewport) => {
        drawLines(frame, viewport.rect, lines, viewport.api.offset())
      }),
    )
  }

  return {
    theme,
    mouse: true,
    view,
    agent: agentServer({
      name: "tui-finder",
      allow: () => true,
    }),
    keys: (key: Key) => {
      if (matchesShortcut(key, "ctrl+q")) {
        process.exit(0)
      }
      return false
    },
  } as const
}

export const demo: Demo = {
  title: "Finder",
  tagline: "a directory tree, a Markdown preview and MCP",
  hints,
  options: createOptions,
  probe: (app) => {
    app.focus("filter")
    app.type("demo")
    app.advance(100)
    app.press("tab")
    app.press("down")
    app.press("enter")
    app.advance(200)
  },
}

if (import.meta.main) {
  runApp(demo.options())
}
