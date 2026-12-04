# Architecture

## Current prototype

A TypeScript monorepo with a React/Vite frontend on Netlify, a Fastify API, and shared matching and tracking logic. The demo uses sample posts and simulates replies. The API supports local configuration and webhook verification.

## First iteration

1. A creator signs in with Meta, selects a published post, and configures a keyword, the first DM and its button, public reply variants, and the resource link. Show delivery status and button taps.
2. On activation, use the Instagram API to scan comments posted between publication and activation. For keyword matches, queue any eligible first DM or public reply still missing.
3. Verify and acknowledge Instagram comment webhooks, then match the keyword with tolerance for typos, case, and accents. Queue the first DM, then a public reply. A button postback records the tap and queues the resource DM.
4. A daily cron job reconciles matching comments through the Instagram API. It catches missed webhooks and checks first DMs and public replies independently, queuing only missing eligible actions. If the private reply window has closed, only the public reply is eligible.

Use test mode by default and require explicit confirmation before sending to Instagram. Deduplicate deliveries, drain the queue oldest first within the API quota, and surface pending, expiring, and failed deliveries.

Proposed production storage is managed Postgres for accounts, automations, events, and delivery jobs. Use allowlisted Meta accounts, HTTP-only sessions, and encrypted tokens. Before enabling live sends, verify Meta login, webhook access and App Review requirements, and postback buttons in private replies.
