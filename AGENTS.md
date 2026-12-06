# Rules for this repo

- Connected Instagram accounts belong to real creators: no write action (DMs, public replies, subscriptions) without explicit confirmation. Dry run/test mode by default.
- Never print secrets. Never commit or push secrets or information tied to any specific real Instagram account, including in code, configuration, docs, fixtures, and tests. Keep `.env` files out of Git, read secrets from environment variables, and use fictional account data in the repository.
- Chat in Spanish; repo content (code, docs, commits) in English. UI and default DM/reply texts are Spanish for now.
- No code comments; verbose self-explanatory names.
- Minimum dependencies and customization. TypeScript on front (React) and back.
- Always work on a separate branch. Create one before making changes if you are on `main`.
- Ask for confirmation before writing to `main` or directly changing live Netlify or Cloudflare infrastructure. Routine work on other branches needs no confirmation. The Instagram write rule above still applies.
- Always commit completed changes and push the working branch to `origin`.
- After merging a pull request, delete its branch from `origin` once the merge is confirmed. Keep the local branch.
- Read `docs/ARCHITECTURE.md` before designing anything.
- Keep `docs/ARCHITECTURE.md` limited to essential architecture decisions and constraints.
