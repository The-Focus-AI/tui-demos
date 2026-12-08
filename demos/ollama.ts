/**
 * A tiny Ollama client: list the models this machine has, and stream a chat reply.
 * No dependencies, just fetch. Ollama serves NDJSON when `stream` is true.
 */

export interface OllamaModel {
  /** The name to send back, such as `llama3.2:latest`. */
  name: string
  /** Bytes on disk, or the size of a cloud model's manifest. */
  size: number
  /** `7B`, `70B`, or "" when the model doesn't say. */
  parameterSize: string
  /** `llama`, `qwen2`, … or "". */
  family: string
  /** `Q4_K_M`, `mxfp8`, … or "". */
  quantization: string
  /** `completion`, `vision`, `tools`, … */
  capabilities: readonly string[]
  /** True for a model that runs on ollama.com. */
  remote: boolean
}

export interface ChatTurn {
  role: "system" | "user" | "assistant"
  content: string
}

export interface StreamStats {
  /** Chunks of content received. */
  chunks: number
  /** Characters of content received. */
  characters: number
  /** Milliseconds from the request to the first content chunk. */
  firstContentMs: number
  /** Milliseconds from the request to the last chunk. */
  milliseconds: number
  /** The model's own count of generated tokens, when it reports one. */
  tokens: number
  /** Tokens a second from the model's own timings, 0 when it doesn't say. */
  tokensPerSecond: number
}

export interface StreamRequest {
  model: string
  messages: readonly ChatTurn[]
  /** Extra Ollama options, such as `{ temperature: 0.4 }`. */
  options?: Record<string, unknown>
  host?: string
  signal?: AbortSignal
  /** A piece of the answer. */
  onContent: (text: string) => void
  /**
   * A piece of a reasoning model's thinking. It is not part of the answer; show it as
   * progress. `total` is how many characters of thinking have arrived.
   */
  onThinking?: (text: string, total: number) => void
}

/** Where Ollama listens: `OLLAMA_HOST`, else the default. */
export function ollamaHost(): string {
  const raw = (process.env.OLLAMA_HOST ?? "127.0.0.1:11434").trim() || "127.0.0.1:11434"
  let host = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`
  // Ollama prints its listen address as 0.0.0.0, which is not an address to connect to.
  host = host.replace("0.0.0.0", "127.0.0.1")
  return host.replace(/\/+$/, "")
}

interface Tagged {
  name?: unknown
  size?: unknown
  remote_host?: unknown
  capabilities?: unknown
  details?: { family?: unknown; parameter_size?: unknown; quantization_level?: unknown }
}

function text(value: unknown): string {
  return typeof value === "string" ? value : ""
}

/** The models this Ollama has, newest first, chat-capable ones included. */
export async function listOllamaModels(options: { host?: string; signal?: AbortSignal } = {}): Promise<OllamaModel[]> {
  const host = options.host ?? ollamaHost()
  const response = await fetch(`${host}/api/tags`, {
    signal: options.signal ?? AbortSignal.timeout(2500),
    headers: { accept: "application/json" },
  })
  if (!response.ok) {
    throw new Error(`Ollama answered ${response.status} for ${host}/api/tags`)
  }
  const body = (await response.json()) as { models?: Tagged[] }
  const models: OllamaModel[] = []
  for (const entry of body.models ?? []) {
    const name = text(entry.name)
    if (!name) {
      continue
    }
    models.push({
      name,
      size: typeof entry.size === "number" ? entry.size : 0,
      parameterSize: text(entry.details?.parameter_size),
      family: text(entry.details?.family),
      quantization: text(entry.details?.quantization_level),
      capabilities: Array.isArray(entry.capabilities) ? entry.capabilities.filter((one): one is string => typeof one === "string") : [],
      remote: text(entry.remote_host).length > 0 || name.endsWith(":cloud"),
    })
  }
  // Chat models first, then everything else that can complete.
  models.sort((a, b) => {
    const score = (model: OllamaModel) =>
      model.capabilities.includes("completion") ? (model.remote ? 1 : 0) : 2
    const byKind = score(a) - score(b)
    return byKind !== 0 ? byKind : a.name.localeCompare(b.name)
  })
  return models
}

/** The models that can hold a conversation. */
export function chatModels(models: readonly OllamaModel[]): OllamaModel[] {
  const chat = models.filter((model) => model.capabilities.length === 0 || model.capabilities.includes("completion"))
  return chat.length > 0 ? chat : [...models]
}

interface Chunk {
  message?: { content?: unknown; thinking?: unknown }
  error?: unknown
  done?: unknown
  eval_count?: unknown
  eval_duration?: unknown
}

function errorOf(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: unknown }
    const message = text(parsed.error)
    if (message) {
      return message
    }
  } catch {
    // Not JSON: fall through to the body itself.
  }
  return body.trim().slice(0, 300) || "Ollama returned an error"
}

/**
 * Sends a chat and calls `onContent` as the answer arrives. Resolves with the model's
 * timings once it is done. Abort it with `signal`.
 */
export async function streamOllamaChat(request: StreamRequest): Promise<StreamStats> {
  const host = request.host ?? ollamaHost()
  const started = performance.now()
  const stats: StreamStats = {
    chunks: 0,
    characters: 0,
    firstContentMs: 0,
    milliseconds: 0,
    tokens: 0,
    tokensPerSecond: 0,
  }
  let thinking = 0

  const response = await fetch(`${host}/api/chat`, {
    method: "POST",
    signal: request.signal,
    headers: { "content-type": "application/json", accept: "application/x-ndjson" },
    body: JSON.stringify({
      model: request.model,
      messages: request.messages,
      stream: true,
      ...(request.options ? { options: request.options } : {}),
    }),
  })

  if (!response.ok) {
    throw new Error(errorOf(await response.text()))
  }
  if (!response.body) {
    throw new Error("Ollama sent no stream")
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""

  function consume(line: string) {
    const trimmed = line.trim()
    if (!trimmed) {
      return
    }
    let chunk: Chunk
    try {
      chunk = JSON.parse(trimmed) as Chunk
    } catch {
      return
    }
    if (chunk.error !== undefined) {
      throw new Error(text(chunk.error) || "Ollama returned an error")
    }
    const content = text(chunk.message?.content)
    if (content) {
      if (stats.chunks === 0) {
        stats.firstContentMs = Math.round(performance.now() - started)
      }
      stats.chunks++
      stats.characters += content.length
      request.onContent(content)
    }
    const thought = text(chunk.message?.thinking)
    if (thought) {
      thinking += thought.length
      request.onThinking?.(thought, thinking)
    }
    if (chunk.done === true) {
      if (typeof chunk.eval_count === "number") {
        stats.tokens = chunk.eval_count
      }
      if (typeof chunk.eval_duration === "number" && chunk.eval_duration > 0 && stats.tokens > 0) {
        stats.tokensPerSecond = Math.round((stats.tokens / (chunk.eval_duration / 1e9)) * 10) / 10
      }
    }
  }

  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }
    buffer += decoder.decode(value, { stream: true })
    let newline = buffer.indexOf("\n")
    while (newline >= 0) {
      consume(buffer.slice(0, newline))
      buffer = buffer.slice(newline + 1)
      newline = buffer.indexOf("\n")
    }
  }
  buffer += decoder.decode()
  consume(buffer)

  stats.milliseconds = Math.round(performance.now() - started)
  return stats
}

/** `1.2 GB` for a model's size. */
export function sizeOf(bytes: number): string {
  if (bytes <= 0) {
    return "—"
  }
  const units = ["B", "KB", "MB", "GB", "TB"]
  let value = bytes
  let unit = 0
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000
    unit++
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}