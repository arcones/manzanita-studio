# manzanita-studio

Manzanita Studio helps Instagram creators turn keyword comments into public replies and private messages.
Creators can deliver resources when a commenter taps a button and track delivery for each comment.

To enable the single-account email sign-in pilot in Meta mode, set `STUDIO_LOGIN_EMAIL` to the pilot recipient and `STUDIO_LOGIN_IG_ID` to the Instagram account they own. The account ID must be in `META_ALLOWED_IG_IDS`. Set `RESEND_API_KEY` and `STUDIO_LOGIN_FROM` to an authorized sender in your ignored local environment file. Use the existing HTTPS origin and apply the D1 migrations before testing.
