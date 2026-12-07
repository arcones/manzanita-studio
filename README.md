# manzanita-studio

Manzanita Studio is a private workspace for one Instagram creator to review comments and configure keyword-triggered DMs.

Enable Netlify Identity with invite-only registration and email confirmation. Set the following on the API server or in the ignored `.env.local` file for local development.

- `APP_MODE=meta` starts the private workspace.
- `NETLIFY_IDENTITY_ORIGIN` is the Netlify site's HTTPS origin, `STUDIO_OWNER_ID` is the creator's confirmed Identity user ID, and `META_PUBLIC_ORIGIN` is the origin users visit.
- `INSTAGRAM_ACCESS_TOKEN` is the server-only token generated for the creator under **API setup with Unified Login** in Meta. The backend calls `graph.facebook.com` using `INSTAGRAM_ACCOUNT_ID` and `META_GRAPH_VERSION`.
- `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID`, and `CLOUDFLARE_D1_API_TOKEN` configure D1. The schema migration creates the automation table on a fresh database and preserves existing drafts on upgrade.

For production, set `META_API_ORIGIN` to the HTTPS API origin in the Netlify build environment. Set the Instagram token in the backend service's private environment. Rotate it there when it expires or is revoked.

Set `INSTAGRAM_PRIVATE_REPLIES_ENABLED=true` on the API server to enable private replies. The token needs Instagram messaging and comment access. The owner activates each post explicitly in the dashboard. Run the backend continuously so it can check active posts every minute and send one text DM with the resource link to matching comments within the reply window.
