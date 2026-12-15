// Magpie provider plugin for the New API (one-api family) deployment at
// https://newapi.0z.hk. It is an OpenAI-compatible relay: sign in with an
// API key, the model list is read from its /v1/models, and chat requests are
// forwarded to its /v1 base with the key as a Bearer token.
//
// Point it at another New API deployment with 0ZAPI_BASE (its /v1 base),
// 0ZAPI_ID (the provider id) and 0ZAPI_WEBSITE (the card's link).

const ID = process.env["0ZAPI_ID"] || "0zapi"
const BASE = (process.env["0ZAPI_BASE"] || "https://newapi.0z.hk/v1").replace(/\/+$/, "")
const WEBSITE = process.env["0ZAPI_WEBSITE"] || "https://newapi.0z.hk"

// num reads a whole number an API may give for a model's limit, or undefined.
const num = (v) => (typeof v === "number" && isFinite(v) && v > 0 ? Math.round(v) : undefined)
// centsTo reads a whole number of cents (an OpenAI billing amount) as dollars, or undefined.
const centsTo = (c) => (typeof c === "number" && isFinite(c) ? c / 100 : undefined)

export const _0zAPI = async () => ({
  config: async (cfg) => {
    cfg.provider ??= {}
    cfg.provider[ID] = {
      name: "0z API",
      npm: "@ai-sdk/openai-compatible",
      api: BASE,
      website: WEBSITE,
      // a template model: the models hook replaces this with the
      // deployment's own /v1/models list, keeping this one's api when it
      // can, so the provider is never left with no address to send to.
      models: {
        "gpt-4o": { name: "gpt-4o" },
      },
    }
  },

  auth: {
    provider: ID,
    methods: [
      // a plain API key: the user pastes the key the deployment issued.
      { type: "api", label: "API key" },
    ],
    loader: async (getAuth) => {
      const a = await getAuth()
      const key = a?.key ?? ""
      return {
        apiKey: key,
        baseURL: BASE,
        // forward as sent, with the key as a Bearer token; the host sends
        // the request to whatever URL the SDK built from baseURL.
        async fetch(url, init) {
          const h = new Headers(init?.headers)
          if (key) h.set("authorization", "Bearer " + key)
          return fetch(url, { ...init, headers: h })
        },
      }
    },
    // magpie's: how much of its allowance the account has used. The relay is
    // a New API (one-api) deployment, so its OpenAI-style billing endpoints
    // answer: /v1/dashboard/billing/subscription with the plan and the totals,
    // and /v1/dashboard/billing/usage with the aggregated usage. It reports
    // what they say: the amount spent, and — when the deployment names a
    // token allowance — the share of it used. Nothing is guessed: a field
    // the relay leaves out is left out, and a relay with no billing answers
    // nothing rather than a zero.
    usage: async (getAuth, _info, options) => {
      const a = await getAuth()
      const key = a?.key ?? ""
      if (!key) return {}
      const read = async (path) => {
        try {
          const r = await fetch(BASE + path, {
            headers: { authorization: "Bearer " + key, accept: "application/json" },
            ...(options?.signal ? { signal: options.signal } : {}),
          })
          return r.ok ? await r.json() : null
        } catch {
          return null
        }
      }
      const sub = await read("/dashboard/billing/subscription")
      const src = sub ?? (await read("/dashboard/billing/usage"))
      if (!src) return {}
      const cents = num(src.total_usage) // OpenAI: cents spent
      const tokens = num(src.total_tokens) // tokens spent
      const windows = []
      const spent = cents != null ? centsTo(cents) : undefined
      if (spent != null) {
        // the amount spent, in dollars, as it is: no used share is said
        // without an allowance to share it against, so a relay that gives
        // the total spent and nothing to spend it against is shown as it is.
        windows.push({ name: "Billing", amount: cents, unit: "cents", display: "$" + spent.toFixed(2) + " spent" })
      }
      // a token allowance the deployment names gives the share used; the
      // total spent alone says no share.
      const allowance = num(src.max_tokens) ?? num(src.plan?.max_tokens) ?? num(src.quota) ?? num(src.total_quota)
      if (tokens != null && allowance) {
        windows.push({ name: "Tokens", amount: tokens, limit: allowance, unit: "tokens", used: Math.min(100, Math.round((tokens / allowance) * 100)) })
      }
      const out = { windows }
      const plan = src.plan?.name
      if (typeof plan === "string" && plan) out.plan = plan
      return out
    },
  },

  provider: {
    id: ID,
    async models(p, { auth, signal }) {
      // read the deployment's own model list with the account's key; when
      // it can't be read (no key, a refused one, the relay down), the
      // template list stands and the provider is still usable.
      if (auth?.key) {
        try {
          const r = await fetch(BASE + "/models", {
            headers: { authorization: "Bearer " + auth.key, accept: "application/json" },
            ...(signal ? { signal } : {}),
          })
          if (r.ok) {
            const j = await r.json()
            const rows = Array.isArray(j?.data) ? j.data : Array.isArray(j?.models) ? j.models : []
            const tmpl = p.models[Object.keys(p.models)[0]]
            const out = {}
            for (const m of rows) {
              const id = typeof m === "string" ? m : m?.id
              if (!id || out[id]) continue
              const limit = {}
              const c = num(m?.context_length) ?? num(m?.context)
              const o = num(m?.max_output_tokens)
              if (c) limit.context = c
              if (o) limit.output = o
              out[id] = { ...(tmpl ?? {}), id, name: String(m?.name ?? id), ...(Object.keys(limit).length ? { limit } : {}) }
            }
            if (Object.keys(out).length) return out
          }
        } catch {
          // fall through to the template list
        }
      }
      return p.models
    },
  },
})
