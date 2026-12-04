# Architecture (draft, to be discussed)

## Product requirements (from the user)
1. Web front, public on the internet, secured with two-factor authentication or by delegating login to Meta.
2. The creator sees their posts and configures, per post: keyword (lax, accepts variations because people misspell it), the DM, the public reply variants and an optional reminder.
3. Everything is driven by webhooks: a new comment with the keyword triggers the flow, no polling.
4. Flow per commenter:
   1. First DM with a button (the CreatorFlow/ManyChat model), sent as a private reply to the comment.
   2. Public reply on the comment ("lo tienes en tus DM"), chosen from variants. The creator picks how many; defaults are provided; custom variants can include the commenter's name.
   3. When the user taps the button, a second DM delivers the resource. The tap is the tracking signal for "opened".
   4. Optional reminder, a private DM sent 24 hours after the first DM if the user has not tapped the button. The delay is fixed, not configurable.
5. Code in the user's GitHub account. Front on GitHub Pages or Netlify; a hosted database in the Heroku style.
6. Frontend in React with TypeScript. Backend: best fit, no strong opinion.

## Proposed stack (recommendation)
- Language: TypeScript everywhere, one monorepo (`apps/web`, `apps/api`, `packages/shared`).
- Front: React + TypeScript with Vite, hosted on Netlify (Pages has no server features; either works for static files).
- Back: Node + TypeScript with Fastify, one small long-running service (Render or Fly.io) rather than only serverless functions. Reason: webhooks must be acknowledged fast, sends go through a queue that respects the roughly 60 calls per hour quota, and reminders need a scheduler; a single process with a job loop is simpler than stitching scheduled functions.
- Database: managed Postgres (Neon or Supabase free tiers; Heroku Postgres has no free tier). Queue implemented as a jobs table (`SELECT ... FOR UPDATE SKIP LOCKED`), no Redis.
- Login: Meta OAuth (Login with Meta) as the only login, restricted to an allowlist of Instagram user ids, so there are no passwords. Meta account two-factor then protects the app. Session in an HTTP-only cookie. Tokens stored encrypted at rest.

## Main data model (sketch)
- `account` (instagram user id, encrypted token, token expiry).
- `automation` (account, media id, keywords, fuzzy settings, first DM text and button label, resource DM text and link, reminder text, enabled, test mode default on).
- `public_reply_variant` (automation, text template with `{name}` placeholder).
- `comment_event` (comment id, username, text, matched keyword, received at, status).
- `outbound_message` (event, kind: first_dm | resource_dm | reminder_dm | public_reply, status, error, sent at).
- `button_click` (event, clicked at).

## Event flow
0. **Initial backfill when an automation is created** (decided 2026-12-01): read the post's comments through the API (polling, not webhooks, newest first, paged), run the matcher and enqueue everything still unanswered: comments with the keyword and no reply from the account and no existing DM in the conversation. Private replies only work within 7 days of the comment, so older matches get only the public reply (or are listed for the creator to decide). The queue drains at the allowed rate, oldest first. After the backfill, webhooks take over; the same read is reused by the daily reconciliation.
1. Meta posts a `comments` webhook; verify `X-Hub-Signature-256`, store the event, answer 200 immediately.
2. Match the comment against the automations of that media with the lax matcher (tokens, accent and case insensitive, Levenshtein <= 2 for keywords of length 4 or more).
3. Enqueue first DM and public reply jobs; a worker drains the queue at the allowed rate, oldest first, stops on `(#4)` and resumes later.
4. Meta posts a `messaging_postbacks` webhook when the button is tapped; store the click and enqueue the resource DM.
5. A scheduler enqueues reminders for events with a first DM and no click 24 hours after the first DM.
6. Daily reconciliation read of active posts to catch lost webhooks.

## Safety rules carried over
- Test mode by default per automation: events are matched and logged, nothing is sent until the creator turns it on explicitly.
- Idempotency: one first DM per comment id, one public reply per comment id.
- Stop and alert on repeated failures; surface failed, pending and about-to-expire items in the UI.

## Risks and open questions to verify before building
1. **Scheduled posts (decided: out of scope)**: the API does not expose posts scheduled in the app, only published media. The UI lists published posts. The gap for early comments is closed by the initial backfill below.
2. **Reminder DM**: the reminder is sent 24 hours after the first DM, which is exactly when the standard messaging window (24 hours after the user's last message) closes, so it may be impossible. A private reply opens a single message to the commenter; a reminder to someone who never replied or tapped may be impossible. After a tap the window is open 24 hours. Verify in Meta docs and with a test before promising this feature; a fallback is a public reply nudge or a quick-reply based first message.
3. **Development mode**: webhooks may fire only for users with a role on the app. Live mode needs Advanced Access and App Review (privacy policy, data deletion URL, screencast, maybe business verification). While only a few accounts are managed, check whether development mode with each creator as app admin is enough.
4. **Login with Meta**: confirm the OAuth flow available to this app type, and the long-lived token refresh. It delegates identity, not our webhook security.
5. **Button payload**: confirm the DM template with a postback button is allowed as the first message of a private reply, and the exact webhook payload.
6. **Quota**: roughly 60 calls per hour in development mode; a viral post can exceed it, so the queue must prioritise the oldest and warn at day 5 of the 7-day private-reply window.
7. **Hosting choice**: Render or Fly.io versus Netlify Functions plus scheduled functions. Decide after item 3.

## Proposed MVP order
1. Minimal service that receives webhooks for one test post and logs what actually arrives in development mode (answers items 3 and 5).
2. Matcher and first DM with button plus click tracking, in test mode.
3. Resource DM on click and public reply variants.
4. UI with login and automation configuration.
5. Reminder (only if item 2 allows it) and insights.
