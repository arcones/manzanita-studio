# Context from the first campaign (run by script, Nov 2026)

## Why this project exists
A creator ran a post where commenting a keyword returned a free guide (a shared-drive link) by DM. ManyChat ran out of quota, so we replied with scripts. CreatorFlow was then used for new comments. Both tools have gaps we want to close.

## Meta app and token
- The Instagram user id and the token are read from environment variables (for example from a local file outside the repo), never stored in the repo.
- New Meta apps cannot use Instagram Login; the unified Facebook-login configuration is used. The token came from the app dashboard and works on `https://graph.facebook.com` (v23.0) only, not on graph.instagram.com.
- Permissions: `instagram_basic`, `instagram_manage_messages`, `instagram_manage_comments`. The app is in development mode.

## API behaviour observed
- Private reply to a comment: `POST /{ig-user-id}/messages` with `recipient.comment_id`. One private reply per comment, only within 7 days.
- Public reply: `POST /{comment-id}/replies`.
- Comments: `GET /{media-id}/comments` newest first, page size 100, fields `id,text,username,timestamp,replies{username,text}`. Timestamps are UTC.
- Conversations: `GET /{ig-user-id}/conversations?platform=instagram&fields=participants,updated_time,messages.limit(N){from,created_time,message}`, newest first. Heavy pages can return HTTP 500 code 1 "reduce the amount of data"; halve the page size and retry. A public reply POST also returned that same transient 500 once; retry later.
- Rate limit: error `(#4) Application request limit reached`, about 60 calls per hour in practice (27-34 comments per hour with DM plus public reply, about 50-60 with public reply only). Failed calls count. Stop at the first #4. Reads of conversations (about 130 pages) did not trigger it.
- Deleted users make a private reply fail with `(#100)` user not found.

## CreatorFlow flow (the model we want to copy and improve)
1. Comment with the keyword triggers a first DM ("thanks for your interest") with a button.
2. When the user taps the button, a second message (generic template card with a call to action) delivers the resource.
3. It never replies publicly, does not handle typos or plurals, and gives no per-user report.
4. Result on 566 unanswered comments: about 222 tapped the button, about 328 only got the first DM, 15 got nothing (8 of them plain keyword comments, cause unknown).
5. Tapping the button is what makes the final delivery possible and gives click tracking; people who do not tap are the ones a reminder would target.

## Decisions and rules from the campaign
- Dry run by default; no real send without explicit user confirmation (typed SEND in scripts).
- Several public reply variants, one chosen per comment, so the replies do not look robotic.
- Typo handling: Levenshtein distance <= 2 on tokens against the keyword (length 4-9) to avoid false positives with similar real words. About 2% of commenters misspell the keyword. The approved list was shown in a dry run first.
- Batches sized to the quota (50 per hour for public-only, 40 for DM plus reply) with caching of comments to save calls.

## Running log
- Public-reply-only passes (1 call per comment) ran at 50 per hour for 8 batches without hitting `(#4)`. One public reply failed once with the transient HTTP 500 code 1 and was retried by comment id.
- The public reply POST that returned HTTP 500 code 1 had actually been published. Before retrying a failed reply, read the comment's replies to avoid duplicates. Final: 649 public-reply-only comments done in 13 batches of 50 at one batch per 65 minutes, no `(#4)` in the whole pass.
- Matcher cases seen in real comments: a dropped or swapped letter, a plural, a space inside the word, plus unrelated one-word comments that must not match. A commenter who posts the keyword twice (exact plus typo) only needs one DM and one public reply. Some typo commenters had already received the resource in earlier runs, so the matcher must check existing conversations before sending.
- CreatorFlow skipped plain-keyword comments repeatedly (11 cases, still unanswered about 6 hours later), so its skips are real misses, not eventual consistency. This supports the reconciliation read and the initial backfill in the app.
