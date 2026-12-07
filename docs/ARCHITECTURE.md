# Architecture

- **Local development** uses ngrok restricted to this machine’s public egress IP.
- **Stack:** TypeScript monorepo with React/Vite on Netlify, Fastify, and Cloudflare D1. [Terraform](../infra/cloudflare/main.tf) manages D1. [GitHub Actions](../.github/workflows/d1-migrations.yml) runs tests and migrations on every push and publishes the frontend from `main` only.
- **Automation:** The owner explicitly activates each post. While the backend is running, it scans active posts every minute and sends eligible keyword matches a single text DM with the resource link, oldest first. The comment preview is read-only.
- **Public replies:** If enabled for the post, the worker selects a reply variant and publishes it under a matching comment after the DM is confirmed. D1 reserves each public reply independently.
- **Delivery:** D1 stores the configuration by account and post. Before sending, it checks that the automation is still active and reserves the comment. The reservation prevents duplicates even when Meta does not confirm delivery.

## Sign-in

- Netlify Identity provides email and password sign-in for the creator. The API verifies the session and grants access only to the configured Identity user ID.
- The backend reads the creator's Unified Login token from its private environment and verifies access to the configured Instagram account via `graph.facebook.com`.
- For local testing, open the email callback on the ngrok origin if the published frontend cannot handle it yet.
