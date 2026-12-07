# manzanita-studio

Manzanita Studio helps Instagram creators turn keyword comments into public replies and private messages.
Creators can deliver resources when a commenter taps a button and track delivery for each comment.

Enable Identity on the Netlify site and leave email confirmation enabled. Set `NETLIFY_IDENTITY_ORIGIN` to that site's HTTPS origin on the Meta API server and in the ignored environment file for local Vite development. Set `META_PUBLIC_ORIGIN` to the origin users visit. For production, keep `META_API_ORIGIN` pointed at the HTTPS API in the Netlify build environment.

To adopt an existing Instagram connection without repeating Meta OAuth, set `STUDIO_LEGACY_IDENTITY_USER_ID` to the intended user's ID from Netlify Identity and `STUDIO_LEGACY_IG_ID` to the corresponding existing connection ID. The API associates the previously unowned row on that user's first verified session. Optionally keep `META_ALLOWED_IG_IDS` for a pilot.
