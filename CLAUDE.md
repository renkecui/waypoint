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

## Branches

More than one session may work on this repo at once, so never edit or commit in the main checkout.

1. Start: `git fetch`, then `git worktree add -b <branch> ../waypoint-worktrees/<branch> origin/main`. One branch and
   one worktree per session. Run `npm ci` there. Use your own port for a dev server.
2. Commit only your own changes there.
3. Verify: `npm test`, `npm run build`, and try anything visible in the browser.
4. Merge without asking once all of that passes: `git fetch`, `git rebase origin/main`, run the tests and build again if
   the rebase brought in anything, then `git push origin HEAD:main`. If the push is refused, repeat this step. Never
   force-push `main`. If something fails or a conflict isn't clear-cut, don't merge; ask the owner.
5. A push to `main` publishes the site, so check that its deploy run succeeds.
6. Clean up your own branch: `git worktree remove` it, `git branch -d` it, and `git pull --ff-only` in the main checkout
   if that is clean. Leave other sessions' branches and worktrees alone.
