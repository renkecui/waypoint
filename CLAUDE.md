# Rules for AI assistants working in this repo

- This site is public. Never commit personal data: real names, points balances, member
  numbers, trips or anything from a user's local storage. Sample data must be made up.
- Accounts and sync use Firebase over its REST API (`src/cloud.ts`). The CSP allows only those
  three Google hosts and the chat's helper. Don't add other network calls, analytics, third-party scripts or web
  fonts, and don't loosen the CSP in `vite.config.ts` or `firestore.rules` without the owner's say-so.
- The Waypoint login password goes only to Firebase and is never kept. Never ask for or store
  airline, hotel or bank passwords.
- HTML-escape all user text (`esc` in `src/ui.ts`) and send all loaded data through
  `src/validate.ts`.
- The chat's helper (`worker/`, a Cloudflare Worker on the free plan) only suggests changes. Keep it free: never add
  billing, and keep the daily limits. `brief` in `src/edits.ts` decides what it sees: no names, emails, points, member
  numbers or notes. Suggestions are untrusted: check them in `applyEdits`, and save only after the person presses Apply.
- The same Worker keeps the calendar links people turn on. They open without a login, so they must stay opt-in, keep
  their long random code, and never include prices, points, notes or emails (`calendarFile` in `src/calendar.ts`).
- Flight search, if added, runs in code against flight data APIs, never through AI tools.
