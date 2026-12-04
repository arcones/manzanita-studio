# manzanita-chati

Comment-to-DM automation manager for creators on Instagram: a keyword in a comment triggers a private message with a button and a public reply. Tapping the button delivers the resource.

Status: local development with mock data; nothing is sent to Instagram yet. Start with `docs/ARCHITECTURE.md`; `docs/CONTEXT.md` summarizes the first campaign and its API constraints.

- `docs/CONTEXT.md`: API behaviour, quota, CreatorFlow findings, rules from the first campaign.
- `docs/ARCHITECTURE.md`: requirements, proposed architecture, risks and open questions.
- `AGENTS.md`: instructions for coding agents working in this repository.

## Hosted frontend demo

GitHub Actions builds and publishes the frontend demo to Netlify on pushes to `main`. Demo changes are stored in memory for the current page session. Link validation checks URL format only. The demo needs no API, Instagram credentials, or database.

Create a Netlify project and configure the GitHub Actions variable `NETLIFY_SITE_ID` with its Project ID. Store a Netlify access token in the GitHub Actions secret `NETLIFY_AUTH_TOKEN`. If the project is linked to Git, stop Netlify builds so the **Deploy frontend demo to Netlify** workflow handles publishing. The workflow reports the live URL in the `netlify-production` deployment.

To build the same demo locally, run `npm exec --workspace @manzanita/web -- vite build --mode demo` from the repository root.
