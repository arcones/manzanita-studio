# Architecture

- **Local development** uses ngrok restricted to this machine’s public egress IP.
- **Stack:** TypeScript monorepo with React/Vite on Netlify, Fastify, and Cloudflare D1. [Terraform](../infra/cloudflare/main.tf) manages D1. [GitHub Actions](../.github/workflows/d1-migrations.yml) runs tests and migrations on every push and publishes the frontend from `main` only.
- **Automation:** The dashboard reads posts and comments from Instagram. D1 stores test-mode drafts by Instagram account and post. Real sends require explicit confirmation.

## Sign-in

- Netlify Identity provides email and password sign-in for the creator. The API verifies the session and grants access only to the configured Identity user ID.
- The backend reads the creator's access token from its private environment, verifies the account against `graph.instagram.com`, and opens the panel directly after sign-in.
- For local testing, open the email callback on the ngrok origin if the published frontend cannot handle it yet.
