# manzanita-chati

Comment-to-DM automation manager for creators on Instagram: a keyword in a comment triggers a private message with a button and a public reply. Tapping the button delivers the resource.

The demo uses sample posts and simulates Instagram replies. Changes reset on reload, and link validation checks URL format only.

## Local frontend demo

Run from the repository root with Node.js 24.

```sh
npm ci
npm run dev --workspace @manzanita/web -- --mode demo
```

Open http://localhost:5173/. To build the static demo, run `npm exec --workspace @manzanita/web -- vite build --mode demo`.

## Netlify deployment

For a Git-linked Netlify project, use these settings.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Project or package directory | `apps/web` |
| Base directory | Leave blank to build from the repository root |
| Build command | `npm exec --workspace @manzanita/web -- vite build --mode demo` |
| Publish directory | `apps/web/dist` |
| Functions directory | Leave blank |

The root [netlify.toml](netlify.toml) sets the build command, publish directory, and Node.js 24. The static demo requires no API, database, Instagram credentials, or environment variables in the Netlify UI.

If GitHub Actions handles publishing, stop Netlify's Git-triggered builds to avoid duplicate deploys. The [deployment workflow](.github/workflows/netlify.yml) runs on pushes to `main` and uses the GitHub Actions variable `NETLIFY_SITE_ID` and secret `NETLIFY_AUTH_TOKEN`. It reports the live URL in the `netlify-production` deployment.

See [the architecture](docs/ARCHITECTURE.md) for the first iteration's scope.
