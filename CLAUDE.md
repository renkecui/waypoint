# Rules for AI assistants working in this repo

- This site is public. Never commit personal data: real names, points balances, member
  numbers, trips or anything from a user's local storage. Sample data must be made up.
- Keep the app fully client-side. Don't add network calls, analytics, third-party
  scripts or web fonts, and don't loosen the CSP in `vite.config.ts` without the owner's say-so.
- Never collect or store account passwords.
- HTML-escape all user text (`esc` in `src/ui.ts`) and send all loaded data through
  `src/validate.ts`.
- Flight search, if added, runs in code against flight data APIs, never through AI tools.
