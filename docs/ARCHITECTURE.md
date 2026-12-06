# Architecture

- **Stack:** TypeScript monorepo with React/Vite on Netlify, Fastify, and Cloudflare D1. [Terraform](../infra/cloudflare/main.tf) manages D1. [GitHub Actions](../.github/workflows/d1-migrations.yml) runs tests and migrations before publishing the frontend on every push.
- **Today:** The public `/demo` simulates replies. The root uses Meta Unified Login. Set `META_API_ORIGIN` to the hosted Fastify HTTPS origin to proxy `/api/meta/*` through Netlify. The read-only pilot lists real posts and counts for allowlisted accounts. D1 stores encrypted connections and expiring sessions. Browsers receive an HTTP-only session cookie.
- **Automation:** A keyword match queues the first DM with a button, then a public reply. A button tap queues the resource DM. Webhooks handle new comments, activation backfills from publication, and a daily cron recovers missed DMs and public replies.
- **Delivery rules:** Default to test mode and require explicit confirmation for real sends. Deduplicate actions and prioritize the oldest original comment with an eligible action pending. Respect API quotas and the private reply window.
