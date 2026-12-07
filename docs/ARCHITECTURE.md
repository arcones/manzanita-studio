# Architecture

- **Local development** uses ngrok restricted to this machine’s public egress IP.
- **Stack:** TypeScript monorepo with React/Vite on Netlify, Fastify, and Cloudflare D1. [Terraform](../infra/cloudflare/main.tf) manages D1. [GitHub Actions](../.github/workflows/d1-migrations.yml) runs tests and migrations on every push and publishes the frontend from `main` only.
- **Automation:** A keyword match queues the first DM with a button, then a public reply. A button tap queues the resource DM. Webhooks handle new comments, activation backfills from publication, and a daily cron recovers missed DMs and public replies.
- **Delivery rules:** Default to test mode and require explicit confirmation for real sends. Deduplicate actions and prioritize the oldest original comment with an eligible action pending. Respect API quotas and the private reply window.

## Sign-in

- Users register with email and password through Netlify Identity. The frontend completes email confirmation and password recovery from Netlify's links.
- The API verifies the Identity session and loads the user's encrypted Instagram connections from D1 by Identity user ID. Signing out ends the Identity session and preserves the connection.
- With Identity enabled, Meta OAuth runs only when a signed-in user connects or reconnects Instagram.
- For local testing, open the email callback on the ngrok origin if the published frontend cannot handle it yet.
