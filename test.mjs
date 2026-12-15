// Exercises the plugin against a local stand-in for newapi.0z.hk: a
// /v1/models that needs the key and a /v1/chat/completions that answers.
import http from "node:http"

const PORT = 0
  const KEY = "sk-test-123"

const server = http.createServer((req, res) => {
  const auth = req.headers.authorization || ""
  if (auth !== "Bearer " + KEY) {
    res.writeHead(401, { "content-type": "application/json" })
    return res.end(JSON.stringify({ error: { message: "invalid key" } }))
  }
  const u = new URL(req.url, "http://127.0.0.1")
  // the relay's OpenAI-style billing endpoints, for the usage hook
  if (req.method === "GET" && u.pathname === "/v1/models") {
    res.writeHead(200, { "content-type": "application/json" })
    return res.end(JSON.stringify({
      object: "list",
      data: [
        { id: "gpt-4o", object: "model", owned_by: "0z" },
        { id: "claude-3-5-sonnet", object: "model", owned_by: "anthropic", context_length: 200000, max_output_tokens: 8192 },
      ],
    }))
  }
  if (req.method === "GET" && u.pathname === "/v1/dashboard/billing/subscription") {
    res.writeHead(200, { "content-type": "application/json" })
    return res.end(JSON.stringify({
      plan: { name: "Pro" },
      total_usage: 1250, // cents
      total_tokens: 30000,
      max_tokens: 100000, // the deployment names a token allowance
    }))
  }
  if (req.method === "GET" && u.pathname === "/v1/dashboard/billing/usage") {
    res.writeHead(200, { "content-type": "application/json" })
    return res.end(JSON.stringify({ total_usage: 800, total_tokens: 12000 }))
  }
  if (req.method === "POST" && u.pathname === "/v1/chat/completions") {
    let body = ""
    req.on("data", (c) => (body += c))
    req.on("end", () => {
      res.writeHead(200, { "content-type": "application/json" })
      res.end(JSON.stringify({
        id: "chatcmpl-test",
        model: JSON.parse(body).model,
        choices: [{ index: 0, message: { role: "assistant", content: "hi from 0z" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
      }))
    })
    return
  }
  res.writeHead(404).end()
})

await new Promise((r) => server.listen(PORT, "127.0.0.1", r))
const addr = "http://127.0.0.1:" + server.address().port
process.env["0ZAPI_BASE"] = addr + "/v1"

const { _0zAPI } = await import("./index.js")
const plugin = await _0zAPI()
const assert = (cond, msg) => {
  if (!cond) throw new Error("FAIL: " + msg)
  console.log("ok: " + msg)
}

// 1. config declares the provider with the relay's base and site.
const cfg = {}
await plugin.config(cfg)
const prov = cfg.provider["0zapi"]
assert(prov, "config declares provider 0zapi")
assert(prov.api === addr + "/v1", "provider api is the relay's /v1 base")
assert(prov.website === "https://newapi.0z.hk", "provider website is newapi.0z.hk")
assert(prov.npm === "@ai-sdk/openai-compatible", "provider is openai-compatible")

// 2. models reads the relay's own list with the account's key.
const models = await plugin.provider.models({ models: prov.models }, { auth: { type: "api", key: KEY } })
assert(models["gpt-4o"], "models lists gpt-4o from /v1/models")
assert(models["claude-3-5-sonnet"], "models lists claude-3-5-sonnet")
assert(models["claude-3-5-sonnet"].limit?.context === 200000, "model context limit is read")
assert(models["claude-3-5-sonnet"].limit?.output === 8192, "model output limit is read")

// 3. models without a key keeps the template list.
const tmpl = await plugin.provider.models({ models: prov.models }, { auth: undefined })
assert(tmpl["gpt-4o"], "models with no key keeps the template list")

// 4. the loader gives the key, the base, and a fetch that forwards it.
const loaded = await plugin.auth.loader(async () => ({ type: "api", key: KEY }))
assert(loaded.apiKey === KEY, "loader returns the api key")
assert(loaded.baseURL === addr + "/v1", "loader returns the base URL")
assert(typeof loaded.fetch === "function", "loader returns a fetch")

const r = await loaded.fetch(addr + "/v1/chat/completions", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ model: "gpt-4o", messages: [{ role: "user", content: "hi" }] }),
})
assert(r.ok, "loader.fetch reaches the relay's chat/completions")
const chat = await r.json()
assert(chat.choices[0].message.content === "hi from 0z", "loader.fetch returns the relay's reply")

// 5. usage reads the relay's billing: the amount spent and the token share.
const usage = await plugin.auth.usage(async () => ({ type: "api", key: KEY }))
const billing = (usage.windows || []).find((w) => w.name === "Billing")
const tokens = (usage.windows || []).find((w) => w.name === "Tokens")
assert(usage.plan === "Pro", "usage reads the plan from the billing endpoint")
assert(billing && billing.amount === 1250, "usage reads the amount spent in cents")
assert(billing.display === "$12.50 spent", "usage shows the amount spent in dollars")
assert(tokens && tokens.limit === 100000, "usage reads the token allowance")
assert(tokens.used === 30, "usage reports the token share used")

// 6. usage with no key says nothing, rather than a zero.
const noUsage = await plugin.auth.usage(async () => ({ type: "api", key: "" }))
assert(noUsage.windows === undefined, "usage with no key says nothing")

console.log("\nall checks passed")
server.close()
