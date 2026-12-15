# opencode-ozapi-auth

A Magpie provider plugin that adds the **New API (one-api) deployment at
`https://newapi.0z.hk`** as a provider. It is OpenAI-compatible and signed in
with an API key:

- **Sign-in:** paste the API key the deployment issued (`auth.methods`, `api`).
- **Models:** read from the deployment's own `/v1/models`, so the list is
  whatever the relay holds; each model keeps the provider's `/v1` address.
- **Requests:** chat completions are forwarded to `https://newapi.0z.hk/v1`
  with the key as a `Bearer` token.
- **Usage:** read from the deployment's OpenAI-style billing endpoints
  (`/v1/dashboard/billing/subscription` and `/v1/dashboard/billing/usage`,
  which this relay answers), showing the amount spent and, when the
  deployment names a token allowance, the share of it used.

## Install

A packaged tarball ships beside the plugin folder:

```
magpie plugin add opencode-ozapi-auth-1.0.0.tgz
```

A checkout folder works too, as does a git spec:

```
magpie plugin add ./magpie-plugins/opencode-ozapi-auth
magpie plugin add <git-url-of-the-plugin>
```

Or install from the Plugins page in the Magpie window (Install from a
path / package).

## Provider

| field | value |
| --- | --- |
| id | `ozapi` |
| name | OZ API |
| API | `https://newapi.0z.hk/v1` |
| site | `https://newapi.0z.hk` |

The provider id is `ozapi`, so its models are listed as `ozapi/<model>`.

## Pointing at another deployment

Set these before Magpie loads the plugin to serve another New API relay:

| variable | meaning | default |
| --- | --- | --- |
| `OZAPI_BASE` | the relay's `/v1` base URL | `https://newapi.0z.hk/v1` |
| `OZAPI_ID` | the provider id | `ozapi` |
| `OZAPI_WEBSITE` | the card's website link | `https://newapi.0z.hk` |
