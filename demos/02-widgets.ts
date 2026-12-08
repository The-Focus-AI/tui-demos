import {
  Button,
  center,
  CheckboxGroup,
  Dialog,
  type Frame,
  Input,
  matchesShortcut,
  runApp,
  Select,
  Slider,
  split,
  Switch,
  Table,
  Tabs,
  text,
  Tree,
  type Key,
  type ListboxItem,
} from "tui"
import { chrome, type Demo, type Hint, palette, panel, raised, section, theme } from "./kit.ts"

const hints: readonly Hint[] = [
  ["tab", "focus"],
  ["←→", "tabs"],
  ["enter", "open / press"],
  ["ctrl+q", "quit"],
]

const tabs: readonly ListboxItem[] = [
  { value: "general", label: "General" },
  { value: "modules", label: "Modules" },
  { value: "files", label: "Files" },
  { value: "runs", label: "Runs" },
]

const flavors: readonly ListboxItem[] = [
  { value: "midnight", label: "Midnight" },
  { value: "ember", label: "Ember" },
  { value: "mist", label: "Mist" },
  { value: "solar", label: "Solar" },
]

const modules: readonly ListboxItem[] = [
  { value: "telemetry", label: "Telemetry" },
  { value: "cache", label: "Edge cache" },
  { value: "auth", label: "Passkeys" },
  { value: "images", label: "Image optimizer" },
  { value: "search", label: "Search index" },
  { value: "webhooks", label: "Webhooks" },
]

const tree = [
  {
    value: "src",
    label: "src",
    children: [
      {
        value: "src/app",
        label: "app",
        children: [
          { value: "src/layout", label: "layout.tsx" },
          { value: "src/page", label: "page.tsx" },
          {
            value: "src/api",
            label: "api",
            children: [{ value: "src/api/route", label: "route.ts" }],
          },
        ],
      },
      { value: "src/styles", label: "styles.css" },
    ],
  },
  {
    value: "scripts",
    label: "scripts",
    children: [{ value: "scripts/build", label: "build.ts" }],
  },
  { value: "package", label: "package.json" },
  { value: "readme", label: "README.md" },
]

const runs = [
  { value: "a1", cells: ["#412", "build", "passed", "1.8s"] },
  { value: "a2", cells: ["#413", "test", "passed", "9.4s"] },
  { value: "a3", cells: ["#414", "lint", "warned", "0.9s"] },
  { value: "a4", cells: ["#415", "deploy", "failed", "2.1s"] },
  { value: "a5", cells: ["#416", "build", "passed", "1.7s"] },
  { value: "a6", cells: ["#417", "test", "passed", "8.8s"] },
  { value: "a7", cells: ["#418", "deploy", "passed", "3.0s"] },
]

function createOptions() {
  const state = {
    tab: "general",
    name: "Aurora",
    flavor: "midnight",
    size: 14,
    autosave: true,
    picked: ["telemetry", "cache"] as readonly string[],
    file: "src/page",
    run: "a2",
    saved: false,
    log: [] as string[],
  }

  const notes: Record<string, string> = {
    general: "A field, a select, a slider and a switch",
    modules: "A checkbox group: space checks, enter submits",
    files: "A tree: ←→ fold, ↑↓ move, enter picks",
    runs: "A table: right-aligned numbers, picked rows",
  }

  function field(
    frame: Frame,
    x: number,
    y: number,
    columns: number,
    label: string,
    value: string,
    style = raised({ fg: palette.text }),
  ) {
    text(frame, x, y, label, raised({ fg: palette.muted }))
    text(frame, x, y + 1, value, style, { x, y: y + 1, columns, rows: 1 })
    return y + 2
  }

  function view(frame: Frame) {
    const body = chrome(frame, {
      title: "widget deck",
      tagline: "every built-in component, wired to one state",
      hints,
      right: `${state.tab} · tab, arrows, enter`,
    })
    const [left, right] = split(body, "columns", [-2, -1], 2)
    const [tabRow, contentRow] = split(left, "rows", [1, -1], 1)
    Tabs.Root(
      frame,
      {
        id: "tabs",
        label: "Settings sections",
        items: tabs,
        value: state.tab,
        onValueChange: (value) => {
          state.tab = value
        },
      },
      (root) => Tabs.List(root, tabRow),
    )
    const inside = panel(frame, contentRow, ` ${state.tab} `)
    const pad = { x: inside.x + 1, y: inside.y, columns: Math.max(1, inside.columns - 2), rows: inside.rows - 1 }

    if (state.tab === "general") {
      text(frame, pad.x, pad.y, notes.general, raised({ fg: palette.muted }), pad)
      let y = pad.y + 2
      Input.Root(
        frame,
        {
          id: "name",
          label: "Project name",
          value: state.name,
          placeholder: "Name your project",
          onValueChange: (value) => {
            state.name = value
          },
        },
        (root) => {
          text(frame, pad.x, y, "Project name", raised({ fg: palette.muted }))
          Input.Field(root, { x: pad.x, y: y + 1, columns: pad.columns, rows: 1 })
        },
      )
      y += 3
      Select.Root(
        frame,
        {
          id: "flavor",
          label: "Palette",
          items: flavors,
          value: state.flavor,
          onValueChange: (value) => {
            state.flavor = value
          },
        },
        (root) => {
          text(frame, pad.x, y, "Palette (enter to open)", raised({ fg: palette.muted }))
          Select.Content(root, { x: pad.x, y: y + 1, columns: Math.min(24, pad.columns), rows: 5 })
        },
      )
      y += 7
      Slider.Root(
        frame,
        {
          id: "size",
          label: "Type size",
          min: 10,
          max: 24,
          step: 1,
          value: state.size,
          format: (value) => `${value}pt`,
          onValueChange: (value) => {
            state.size = value
          },
        },
        (root) => Slider.Content(root, { x: pad.x, y, columns: Math.min(30, pad.columns), rows: 1 }),
      )
      y += 2
      Switch.Root(
        frame,
        {
          id: "autosave",
          label: "Autosave",
          checked: state.autosave,
          onCheckedChange: (checked) => {
            state.autosave = checked
          },
        },
        (root) => Switch.Content(root, { x: pad.x, y, columns: Math.min(24, pad.columns), rows: 1 }),
      )
    }

    if (state.tab === "modules") {
      text(frame, pad.x, pad.y, notes.modules, raised({ fg: palette.muted }), pad)
      CheckboxGroup.Root(
        frame,
        {
          id: "modules",
          label: "Modules",
          items: modules,
          value: state.picked,
          onValueChange: (value) => {
            state.picked = value
          },
          onSubmit: (values) => {
            state.log.unshift(`modules saved: ${values.join(", ") || "none"}`)
            frame.redraw()
          },
        },
        (root) => CheckboxGroup.Content(root, { x: pad.x, y: pad.y + 2, columns: pad.columns, rows: modules.length }),
      )
      text(
        frame,
        pad.x,
        pad.y + 3 + modules.length,
        `${state.picked.length} of ${modules.length} on · enter saves the list`,
        raised({ fg: palette.line }),
        pad,
      )
    }

    if (state.tab === "files") {
      text(frame, pad.x, pad.y, notes.files, raised({ fg: palette.muted }), pad)
      Tree.Root(
        frame,
        {
          id: "files",
          label: "Files",
          items: tree,
          defaultExpanded: ["src", "src/app"],
          value: state.file,
          onValueChange: (value) => {
            state.file = value
          },
        },
        (root) => Tree.Content(root, { x: pad.x, y: pad.y + 2, columns: pad.columns, rows: Math.max(3, pad.rows - 3) }),
      )
    }

    if (state.tab === "runs") {
      text(frame, pad.x, pad.y, notes.runs, raised({ fg: palette.muted }), pad)
      Table.Root(
        frame,
        {
          id: "runs",
          label: "Runs",
          columns: [
            { label: "Run", width: 6 },
            { label: "Step" },
            { label: "Result", width: 8 },
            { label: "Time", width: 5, align: "right" },
          ],
          rows: runs,
          value: state.run,
          onValueChange: (value) => {
            state.run = value
          },
        },
        (root) => Table.Content(root, { x: pad.x, y: pad.y + 2, columns: pad.columns, rows: Math.max(3, pad.rows - 3) }),
      )
    }

    // The live state panel: every control above reports here as it changes.
    const side = panel(frame, right, " live state ")
    let y = section(frame, side.x + 1, side.y, side.columns - 2, "from the components")
    y = field(frame, side.x + 2, y, side.columns - 3, "tab", state.tab, raised({ fg: palette.accent }))
    y = field(frame, side.x + 2, y, side.columns - 3, "name", state.name || "(empty)")
    y = field(frame, side.x + 2, y, side.columns - 3, "palette", state.flavor)
    y = field(frame, side.x + 2, y, side.columns - 3, "type size", `${state.size}pt`)
    y = field(frame, side.x + 2, y, side.columns - 3, "autosave", state.autosave ? "on" : "off", raised({
      fg: state.autosave ? palette.lime : palette.muted,
    }))
    y = field(frame, side.x + 2, y, side.columns - 3, "modules", state.picked.join(", ") || "none")
    y = field(frame, side.x + 2, y, side.columns - 3, "file", state.file)
    y = field(frame, side.x + 2, y, side.columns - 3, "run", state.run)

    if (state.log.length > 0) {
      y = section(frame, side.x + 1, y + 1, side.columns - 2, "events")
      for (let index = 0; index < 3 && y + index < side.y + side.rows; index++) {
        text(frame, side.x + 2, y + index, state.log[index] ?? "", raised({ fg: palette.lime }), side)
      }
    }

    const buttonRow = { x: side.x + 2, y: side.y + side.rows - 1, columns: Math.min(22, side.columns - 4), rows: 1 }
    Button.Root(
      frame,
      {
        id: "apply",
        label: "Apply changes",
        onPress: () => {
          state.log.unshift(`${state.name || "untitled"} · ${state.flavor} · ${state.size}pt`)
          state.saved = true
          frame.redraw()
        },
      },
      (root) => Button.Content(root, buttonRow),
    )

    Dialog.Root(
      frame,
      {
        id: "saved",
        label: "Changes applied",
        open: state.saved,
        title: " applied ",
        onOpenChange: (open) => {
          if (!open) {
            state.saved = false
          }
        },
        style: { bg: palette.raised, fg: palette.text },
      },
      (root) =>
        Dialog.Content(root, center(frame.rect, Math.min(46, frame.rect.columns - 4), 10), (content) => {
          const x = content.rect.x + 2
          let row = content.rect.y + 1
          text(frame, x, row, "Saved to the demo's state, not to disk.", raised({ fg: palette.muted }))
          row += 2
          text(frame, x, row, state.name || "untitled", raised({ fg: palette.text, bold: true }))
          row++
          text(frame, x, row, `${state.flavor} · ${state.size}pt · ${state.autosave ? "autosave" : "manual"}`, raised({ fg: palette.muted }))
          row += 2
          Button.Root(
            frame,
            {
              id: "done",
              label: "Done",
              autoFocus: true,
              onPress: () => root.api.close(),
            },
            (button) => Button.Content(button, { x, y: row, columns: 12, rows: 1 }),
          )
        }),
    )
  }

  return {
    theme,
    mouse: true,
    view,
    keys: (key: Key) => {
      if (matchesShortcut(key, "ctrl+q")) {
        process.exit(0)
      }
      return false
    },
  } as const
}

export const demo: Demo = {
  title: "Widget deck",
  tagline: "every built-in component wired to one state",
  hints,
  options: createOptions,
  probe: (app) => {
    app.focus("name")
    app.type(" Nine")
    app.focus("flavor")
    app.press("enter")
    app.press("down")
    app.press("enter")
    app.focus("tabs")
    app.press("right")
  },
}

if (import.meta.main) {
  runApp(demo.options())
}
