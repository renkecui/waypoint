# Todo

## Next
- [ ] Let people with a share link edit the trip, not just view it
- [ ] Points plans: which balances pay for which flights, valued at a chosen cents per point
- [ ] More cities and airports, or let users set coordinates for a city not in the list
- [ ] Print view of a trip
- [ ] Update "Add trip" and "Edit trip" to be simpler and easier to use

## On hold
- [ ] Move Waypoint to its own address on Cloudflare Pages (free), with response headers that GitHub
      Pages can't send. Built on the local branch `own-origin`, not published. To pick it up: merge
      `main` into it, finish testing the page left at the old address (no connection, Google login,
      phone layout), then follow `moved/CUTOVER.md` on that branch.

## Account balances
- [ ] Automatic balance sync needs a provider API (for example AwardWallet's business
      API) and a server to hold its key. That can't run on GitHub Pages without exposing
      the key, so it would need a small backend the owner runs. Never store program
      passwords.

## Flight search
- [ ] Flight search must run in code against flight data APIs, never through AI tools.
      It needs API keys, so it belongs in a backend (see the asia-trip-planner repo's
      todo.md), not in this static site.
