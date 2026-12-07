# Architecture

- **Local development** uses ngrok restricted to this machine’s public egress IP.
- **Stack:** TypeScript monorepo with React/Vite on Netlify, Fastify, and Cloudflare D1. [Terraform](../infra/cloudflare/main.tf) manages D1. [GitHub Actions](../.github/workflows/d1-migrations.yml) runs tests and migrations on every push and publishes the frontend from `main` only.
- **Automation:** The dashboard reads posts and comments from Instagram and stores test-mode automation drafts in D1. Real sends require explicit confirmation.

## Sign-in

- Netlify Identity provides email and password sign-in for the creator. The API verifies the session and grants access only to the configured Identity user ID.
- The backend reads the creator's configured access token from its environment and calls `graph.instagram.com`. It checks that the token belongs to the configured Instagram account before reading it. The panel opens directly after sign-in.
- For local testing, open the email callback on the ngrok origin if the published frontend cannot handle it yet.
