# Architecture

- **Stack:** TypeScript monorepo with React/Vite on Netlify, Fastify, and Cloudflare D1. [Terraform](../infra/cloudflare/main.tf) manages D1. [GitHub Actions](../.github/workflows/d1-migrations.yml) runs tests and migrations before publishing the frontend on every push.
- **Today:** `/demo` simulates replies. `/` connects allowlisted accounts with Meta for read-only access. Netlify proxies to Fastify via `META_API_ORIGIN`. D1 stores encrypted connections and sessions.
- **Automation:** A keyword match queues the first DM with a button, then a public reply. A button tap queues the resource DM. Webhooks handle new comments, activation backfills from publication, and a daily cron recovers missed DMs and public replies.
- **Delivery rules:** Default to test mode and require explicit confirmation for real sends. Deduplicate actions and prioritize the oldest original comment with an eligible action pending. Respect API quotas and the private reply window.
