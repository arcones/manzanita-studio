# Architecture

- **Local development** uses ngrok restricted to this machine’s public egress IP.
- **Sign-in** uses Netlify Identity. Meta OAuth connects Instagram separately. D1 stores each encrypted Instagram connection with its Identity owner.
- **Stack:** TypeScript monorepo with React/Vite on Netlify, Fastify, and Cloudflare D1. [Terraform](../infra/cloudflare/main.tf) manages D1. [GitHub Actions](../.github/workflows/d1-migrations.yml) runs tests and migrations on every push and publishes the frontend from `main` only.
- **Automation:** A keyword match queues the first DM with a button, then a public reply. A button tap queues the resource DM. Webhooks handle new comments, activation backfills from publication, and a daily cron recovers missed DMs and public replies.
- **Delivery rules:** Default to test mode and require explicit confirmation for real sends. Deduplicate actions and prioritize the oldest original comment with an eligible action pending. Respect API quotas and the private reply window.
