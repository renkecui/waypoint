# Todo

## Next
- [ ] Trip sharing between travelers: encrypted export of a single trip
- [ ] Hotel stays per city (name, dates, price, points)
- [ ] Points plans: which balances pay for which flights, valued at a chosen cents per point
- [ ] More cities and airports, or let users set coordinates for a city not in the list
- [ ] Print view of a trip

## Account balances
- [ ] Automatic balance sync needs a provider API (for example AwardWallet's business
      API) and a server to hold its key. That can't run on GitHub Pages without exposing
      the key, so it would need a small backend the owner runs. Never store program
      passwords.

## Flight search
- [ ] Flight search must run in code against flight data APIs, never through AI tools.
      It needs API keys, so it belongs in a backend (see the asia-trip-planner repo's
      todo.md), not in this static site.
