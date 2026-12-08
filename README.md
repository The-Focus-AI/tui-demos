# tui demos

[![check](https://github.com/The-Focus-AI/tui-demos/actions/workflows/check.yml/badge.svg)](https://github.com/The-Focus-AI/tui-demos/actions/workflows/check.yml)

Eleven small terminal apps built with [tui](https://github.com/vercel-labs/tui), a TypeScript
terminal library that draws from a `view` function, handles keys, paste, the mouse and Unicode
widths, and compiles to native with [scriptc](https://www.npmjs.com/package/scriptc).

This is a gallery to read and steal from: each demo is one file, and each one is built to be driven
by a test, not just by a person.

![The fractal explorer, a Mandelbrot set in violet on black](docs/fractal.png)

```console
$ npm install
$ npm run dev            # the launcher: pick a demo, press enter
```

Each app runs on its own too — `node demos/03-life.ts` — and Ctrl+C (or ctrl+q) quits.

## What's inside

| # | Demo | What it shows | File |
| --- | --- | --- | --- |
| 01 | **Key lab** | Every key, chord, paste and mouse report as one `Key` object, with a live event stream. | [`01-keys.ts`](demos/01-keys.ts) |
| 02 | **Widget deck** | `Input`, `Select`, `Slider`, `Switch`, `CheckboxGroup`, `Tree`, `Table`, `Tabs`, `Button` and `Dialog`, all wired to one live state panel. | [`02-widgets.ts`](demos/02-widgets.ts) |
| 03 | **Petri** | Conway's life in a braille canvas (2×4 dots a cell), mouse drawing, speed control and population history. | [`03-life.ts`](demos/03-life.ts) |
| 04 | **Fireworks** | A blocks canvas: shells, gravity, ring bursts with a flash, trails, a skyline and stars. Click to aim. | [`04-fireworks.ts`](demos/04-fireworks.ts) |
| 05 | **Raymarch** | `drawShader`: a ray-marched torus, a tunnel and plasma, recomputed per cell every frame. | [`05-raymarch.ts`](demos/05-raymarch.ts) |
| 06 | **Vault** | A generated maze with `createTilemap`, `createSprite`, a following `createCamera`, `moveBody` collision and `createFixedStep`. | [`06-vault.ts`](demos/06-vault.ts) |
| 07 | **Chat** | A local Ollama model with a model picker, streaming NDJSON, reasoning tokens as status and a Markdown transcript. Falls back to canned answers offline. | [`07-chat.ts`](demos/07-chat.ts) |
| 08 | **Observatory** | A live metrics dashboard: `createChart`, `drawSparkline`, `drawMeter`, and a ring of simulated requests. | [`08-dashboard.ts`](demos/08-dashboard.ts) |
| 09 | **Motion lab** | Three `createSpring`s with different stiffness and damping, a `createTransition`, and all four easing curves plotted. | [`09-motion.ts`](demos/09-motion.ts) |
| 10 | **Finder** | A real directory tree with filtering, a Markdown/file preview, and an `agentServer` for MCP. | [`10-finder.ts`](demos/10-finder.ts) |
| 11 | **Fractal** | Mandelbrot, Burning Ship, Tricorn and a pointer-steered Julia set: braille or blocks, palettes, a landmark tour, wheel zoom at the pointer, drag pan. | [`11-fractal.ts`](demos/11-fractal.ts) |

| Fireworks | Raymarch |
| --- | --- |
| ![A burst of fireworks over a city skyline](docs/fireworks.png) | ![A plasma shader filling the stage](docs/raymarch.png) |

## How the code is organized

```
demos/
  kit.ts          palette, theme, chrome/panel/hints helpers, color math
  ollama.ts       list models from /api/tags, stream /api/chat as NDJSON
  registry.ts     the demo list and the files that run them
  menu.ts         the launcher (spawns a demo, then comes back)
  01-keys.ts … 11-fractal.ts
scripts/
  snapshot.ts     renders every demo with createTestApp, prints the screen
  preview.ts      renders a demo to a PPM image, dots and colors included
  menu-snapshot.ts
  ollama-check.ts lists models and prints one streamed reply (live)
  chat-live.ts    drives the chat demo against Ollama through createTestApp
```

Every demo module exports the same shape:

```ts
export const demo: Demo = {
  title: "Petri",
  tagline: "Conway's life in braille",
  hints: [["space", "pause"]],
  options: createOptions,   // a fresh AppOptions: state + view + fps/keys
  probe: (app) => app.press("space"),  // what a test presses
}

if (import.meta.main) {
  runApp(demo.options())
}
```

That one convention is what makes the launcher, the snapshots and the live tests share the same
apps instead of a copy of them.

## Best practices

### Building a tui app

- **State outside, view pure.** Keep state in ordinary variables and have `view` draw the whole
  screen from it every frame. A change callback mutates; a timer, promise or `onSubmit` also calls
  `frame.redraw()` or `app.redraw()`, because an app without `fps` only draws when something asks
  it to.
- **Make the app a factory.** Return `AppOptions` from `createOptions()` rather than starting at
  import time, and gate `runApp` on `import.meta.main`. `createTestApp` can then run the exact same
  app with no terminal.
- **Give components stable `id`s, and draw the text field before a list or scroll view** so the
  field takes the first focus — or set `autoFocus` explicitly. Leaving a component out of one frame
  resets its state; keep drawing it and let a `Dialog`'s `open` hide it.
- **Measure text in columns.** Use `widthOf`, `truncate` and `wrap`. `string.length` is wrong for
  wide characters and combining marks, and `text()`/`write()` clip rather than split a wide glyph.
- **Paint in surfaces.** A background, a raised panel and an overlay, with text styles merged onto
  the surface (`ink`/`raised`/`overlay` in [`kit.ts`](demos/kit.ts)). A text style replaces the
  background under it, so unmerged text punches holes in a panel.
- **Scale to the rect, not to constants.** The fireworks derive each shell's apex from the stage
  height and the fractal raises its iteration limit with the zoom; both look the same at 80×24 and
  200×50. Remember a cell is about 1:2 — pixels are square only if the canvas gets 2× the rows.
- **Cache expensive work.** Recompute a fractal or a Markdown layout only when its inputs change;
  otherwise blit the cached cells. Keep hot loops allocation-free and draw only the dirty frame.
- **Animate with `frame.animate()` or `fps`.** `animate` asks for one more frame a sixtieth later,
  so a spring or a stream keeps moving without a busy timer. `frame.delta` makes motion independent
  of the frame rate.
- **Design for keys *and* the mouse.** The wheel is `scroll-up`/`scroll-down`, a drag has its own
  action, and a press/release pair is not a click until the pointer stayed put. Use `esc` for
  cancel and keep a quit key (`ctrl+q`) that survives text fields.
- **Know the terminal's collisions.** Ctrl+M is the same byte as Enter, so a `ctrl+m` shortcut never
  fires; `ctrl+k` is safe. Ctrl+C stops the app unless something handled it.
- **Degrade offline.** The chat checks Ollama without blocking the first frame, says what is wrong,
  falls back to canned answers and retries on ctrl+r. A demo that needs a service should still start.
- **Keep data and interface apart.** For a scriptable CLI, pass `output: process.stderr` to `runApp`
  and prompts, and write only the result to stdout. This gallery is interactive only, but the rule
  is why `tui/prompt` reads one line an answer from a pipe.

### Working on this repo

- **One gate: `npm run check`.** It typechecks everything and drives all eleven demos headlessly.
  CI runs the same command on Node 24.
- **Deterministic screens.** Snapshots set `TUI_DEMO_OFFLINE=1`, so no test touches the network or a
  model, and fixed RNG seeds keep the same pixels. Run at 100×30 and 80×24 before calling layout done.
- **Prove it with the real artifact.** `npm run snapshot` prints the screen; `scripts/preview.ts`
  renders the actual cells to an image, which is how two braille bugs were caught that compiles and
  text snapshots missed.
- **Pin what runs.** Commit `package-lock.json`, ignore `node_modules`, generated PPMs and the local
  upstream clone. Keep `private: true` so a stray `npm publish` is refused; the repo is the product.
- **Attribute borrowed code.** The shader and motion demos are adapted from upstream examples under
  Apache-2.0; the license and the note below travel with the repo.
- **Document the controls twice.** In the footer of the app, where people need them, and in this
  README, where people decide whether to run it.

## Adding a demo

1. Add `demos/12-thing.ts` exporting a `demo` with `title`, `tagline`, `hints`, `options` and a
   `probe`, and call `runApp(demo.options())` under `import.meta.main`.
2. Add it to [`demos/registry.ts`](demos/registry.ts); the launcher picks it up.
3. Run `npm run check`, then `npm run snapshot thing` and look at the screen.

## Chat and Ollama

`demos/07-chat.ts` asks a model running on this machine. There is no API key: it uses
[Ollama](https://ollama.com) at `127.0.0.1:11434`, or wherever `OLLAMA_HOST` points.

```console
$ ollama serve              # only if it isn't already running
$ ollama pull llama3.2      # any chat model you like
$ npm run dev               # 07 Chat → ctrl+k to pick a model
```

- **Model picker**: reads `GET /api/tags`, keeps the models that report `completion`, and offers
  them in a `Select`. Cloud models are marked ☁.
- **Streaming**: `POST /api/chat` with `stream: true`; the client parses NDJSON and appends
  `message.content` as it arrives.
- **Reasoning models**: `message.thinking` is counted and shown under "ollama → thinking", never
  mixed into the answer.
- **Stats**: the model's own `eval_count`/`eval_duration` become "last reply: 4.9s · 74.8 tok/s".
- **Esc** aborts the request (an `AbortController`) and keeps the partial answer.
- **Offline**: the demo says so, falls back to canned Markdown, and retries on ctrl+r.

To check the plumbing without the TUI:

```console
$ node scripts/ollama-check.ts            # list models, stream one reply, print stats
$ node scripts/ollama-check.ts llama3.2   # pick a model
```

## Fractal

`demos/11-fractal.ts` renders escape-time sets into a `createCanvas` and only recomputes when the
view changes; every other frame is a blit.

| Input | Does |
| --- | --- |
| drag / arrows / wasd | pan (hold shift for a fine step) |
| wheel, `+`, `-` | zoom, at the pointer for the wheel |
| click | zoom ×2 there (shift-click zooms out) |
| `1`–`4` | Mandelbrot, Burning Ship, Tricorn, Julia |
| `t` | tour: seahorse valley, elephant valley, the spiral |
| `p` | palette (abyss, ember, bloom, verdant) |
| `b` | braille or blocks canvas |
| `,` `.` | fewer or more iterations; they also rise with the zoom |
| `r` | reset the current set |
| `q` | quit |

Braille is the default: 2×4 dots a cell, with the set's interior left empty so the painted
background shows through and the dots describe the silhouette. In Julia mode, moving the pointer
walks `c` over `[-2, 1] × [-1.5, 1.5]` and the image follows.

## Checks

```console
$ npm run dev          # launcher
$ npm run typecheck    # tsc over demos and scripts
$ npm run snapshot     # print every demo's screen as text
$ npm run check        # typecheck + a headless pass over every demo
$ node scripts/chat-live.ts   # optional: drive the chat against real Ollama
```

Set `SNAP_COLUMNS`, `SNAP_ROWS` or `SNAP_QUIET=1` to change the snapshot run. To see color, render an
image:

```console
$ node scripts/preview.ts fractal /tmp/f.ppm
$ magick /tmp/f.ppm /tmp/f.png            # or any PPM reader
$ PREVIEW_PANEL=mandelbrot node scripts/preview.ts fractal /tmp/f.ppm   # just the stage
$ PREVIEW_PRESS="t,p,+,click:30:15" node scripts/preview.ts fractal /tmp/f.ppm
```

## Notes

- Requires Node 24 or later; the app files are TypeScript run directly by Node's type stripping.
- The `theme` in `demos/kit.ts` sets explicit hex colors instead of relying on terminal palette
  entries, and `theme.surface` matches the painted raised panels.
- `scriptc` is installed but not needed here. `npx scriptc build demos/03-life.ts -o petri` produces a
  native binary where the code is scriptc-clean; its native install script may need approval first.
- The demos are demos: no package exports, no versioning promises. The upstream `tui` API is
  experimental and will change before 1.0.
- Shader and motion demos are adapted from the `vercel-labs/tui` examples (Apache-2.0). Everything
  else is new. See [`LICENSE`](LICENSE).