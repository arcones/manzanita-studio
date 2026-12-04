# Campaign context

The November 2026 campaign delivered a guide by DM when someone commented a keyword. CreatorFlow sent a button first and delivered the guide after a tap. Of 566 unanswered comments, about 222 tapped and 15 received no DM. The missed comments motivate backfill and reconciliation.

- The campaign token used Facebook Login and Facebook Graph API v23.0 with `instagram_basic`, `instagram_manage_messages`, and `instagram_manage_comments`. The app ran in development mode.
- Instagram allowed one private reply per comment within 7 days. Comments came newest first. Smaller conversation pages helped recover from HTTP 500 code 1.
- The app hit roughly 60 calls per hour. Failed calls counted. Stop on error `(#4)`. A public reply returned HTTP 500 after publishing, so read existing replies before retrying.
- Accept common keyword typos and plurals. Check prior replies and DMs during backfill to avoid contacting the same person twice.
