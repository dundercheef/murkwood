# Draft: GGG OAuth application request

Before sending, check the current process and contact address at
https://www.pathofexile.com/developer/docs (this was written without access to that page).
Send it from your own email and fill in the bracketed parts.

---

**Subject:** OAuth client request: Rotting Host (personal PoE2 build companion)

Hello,

I'd like to register an OAuth client for a small personal tool for Path of Exile 2.

- **Application name:** Rotting Host
- **What it does:** A build-guide web app for my own character. It shows my passive tree, skills and
  gear next to the plan I'm following, so I can see what to take next. It reads my character; it
  doesn't change anything in the game.
- **Account / platform:** [your account name], playing on PlayStation
- **URL:** https://dundercheef.github.io/poe2-build-app/
- **Client type:** Public client (static site, no server), using authorization code with PKCE
- **Redirect URI:** https://dundercheef.github.io/poe2-build-app/
- **Scopes requested:** `account:profile`, `account:characters`
- **Expected use:** One user (me), a few requests per play session, only when I open the app.
- **Source code:** https://github.com/dundercheef/poe2-build-app

It is non-commercial and is not affiliated with or endorsed by Grinding Gear Games. It follows your
API terms and rate limits, and it states your trademarks belong to you.

Thanks for your time,
[your name]
