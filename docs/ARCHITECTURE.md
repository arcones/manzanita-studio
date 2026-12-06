# Architecture

## Current prototype

A TypeScript monorepo with a React/Vite frontend on Netlify, a Fastify API, and shared matching and tracking logic. The demo uses sample posts and simulates replies. The API supports local configuration and webhook verification.

## First iteration

1. A creator signs in with Meta, selects a published post, and configures a keyword, the first DM and its button, public reply variants, and the resource link. Show delivery status and button taps.
2. On activation, use the Instagram API to scan comments posted between publication and activation. For keyword matches, queue any eligible first DM or public reply still missing.
3. Verify and acknowledge Instagram comment webhooks, then match the keyword with tolerance for typos, case, and accents. Queue the first DM, then a public reply. A button postback records the tap and queues the resource DM.
4. A daily cron job reconciles matching comments through the Instagram API. It catches missed webhooks and checks first DMs and public replies independently, queuing only missing eligible actions. If the private reply window has closed, only the public reply is eligible.

Use test mode by default and require explicit confirmation before sending to Instagram. Within the API quota, always prioritize older comments with an eligible first DM or public reply still pending. Use the original comment timestamp regardless of when the job was queued or whether the other action already succeeded. Deduplicate deliveries and surface pending, expiring, and failed deliveries.

Use Cloudflare D1 for cloud persistence. Use allowlisted Meta accounts, HTTP-only sessions, and encrypted tokens. Before enabling live sends, verify Meta login, webhook access and App Review requirements, and postback buttons in private replies.

## Meta read-only pilot

The `meta` frontend lists published media, likes, and comment counts for allowlisted professional Instagram accounts granted through Meta Unified Login. The API reads media on demand. D1 stores encrypted Instagram connections separately from expiring browser sessions. The browser receives an opaque HTTP-only session cookie and uses no persistent storage for account details or media. Logging out deletes the cloud session and preserves the connection. The pilot stores connections and sessions only.

In the Meta app, create an Instagram Unified Login configuration with the Instagram account asset and a system-user access token (SUAT). Register `<public-origin>/api/meta/callback` as a valid OAuth redirect URI. Use the supported Graph API version configured for the app. The pilot checks media access for the configured Instagram IDs with the token returned by the OAuth code exchange.

Set these variables in the backend environment:

| Variable | Value |
| --- | --- |
| `APP_MODE` | `meta` |
| `META_PUBLIC_ORIGIN` | Frontend origin, HTTPS for a hosted pilot |
| `META_APP_ID`, `META_APP_SECRET` | Meta app credentials |
| `META_LOGIN_CONFIG_ID` | Configuration ID from the generated Unified Login URL |
| `META_GRAPH_VERSION` | Supported Graph API version, including the `v` prefix |
| `META_ALLOWED_IG_IDS` | Comma-separated professional Instagram account IDs |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID` | Cloudflare account and D1 database identifiers |
| `CLOUDFLARE_D1_API_TOKEN` | Account-scoped API token with D1 Edit access |
| `META_SESSION_ENCRYPTION_KEY` | Base64-encoded random 32-byte key |

### D1 migrations in GitHub Actions

In GitHub, open **Settings → Secrets and variables → Actions** and configure these repository settings.

| GitHub setting | Names |
| --- | --- |
| Variables | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID` |
| Optional variable | `CLOUDFLARE_D1_DATABASE_NAME` if the database is named something other than `manzanita-studio` |
| Secret | `CLOUDFLARE_D1_API_TOKEN` with D1 Edit |

The [Meta pilot workflow](../.github/workflows/d1-migrations.yml) runs on pushes to `feature/meta-login`. One job runs tests and type checking while another imports the existing database into [Terraform](../infra/cloudflare/main.tf), commits the validated D1 metadata state to the same branch, then applies pending [SQL migrations](../apps/api/migrations) with Wrangler. The import runs only when no state exists. The workflow verifies the database identity against the saved state before applying SQL migrations. State-only commits do not trigger this workflow.

After both jobs succeed, the workflow publishes the Netlify demo using the `NETLIFY_SITE_ID` repository variable or secret and the `NETLIFY_AUTH_TOKEN` repository secret. The run summary links to the deployment. Fastify still needs its own Cloudflare credentials in the backend environment.

Run `npm run dev --workspace @manzanita/api` with that environment and `npm run dev --workspace @manzanita/web -- --mode meta` for local development. Vite proxies `/api` to port 3000. Use the exact frontend origin when registering the callback. For a hosted pilot, build Vite with `--mode meta` and route `/api/meta/*` to Fastify on the same origin. Exclude OAuth callback query strings from proxy access logs. The existing Netlify workflow continues to build the sample demo.
