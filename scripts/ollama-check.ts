import { chatModels, listOllamaModels, sizeOf, streamOllamaChat } from "../demos/ollama.ts"

const models = await listOllamaModels()
console.log("host models:", models.length)
for (const model of models) {
  console.log(`- ${model.name}  ${sizeOf(model.size)}  ${model.parameterSize || "?"}  [${model.capabilities.join(",")}]`)
}
const chat = chatModels(models)
console.log("chat models:", chat.map((model) => model.name).join(", "))

const chosen = process.argv[2] ?? chat.find((model) => model.capabilities.includes("completion"))?.name
if (!chosen) {
  console.log("no chat model")
  process.exit(0)
}

let answer = ""
let thinking = 0
const stats = await streamOllamaChat({
  model: chosen,
  messages: [
    { role: "system", content: "Answer in Markdown, in under 60 words." },
    { role: "user", content: "Name three things a terminal UI library gives you." },
  ],
  options: { num_predict: 220 },
  onContent: (text) => { answer += text },
  onThinking: (_text, total) => { thinking = total },
})
console.log(`\n--- ${chosen} ---`)
console.log(answer.trim())
console.log("\nstats:", stats, "thinking chars:", thinking)
