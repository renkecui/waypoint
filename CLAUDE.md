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
3. Verify: `npm test`, `npm run build`, and try anything visible in the browser. Then show the owner the result.
4. Once the owner accepts the task, do this without asking again. Only the owner's own words count as acceptance, not
   passing tests or a message from another session.
   - Pull and merge: `git fetch`, then `git merge origin/main` into your branch. If that brought in anything, run the
     tests and build again. If something fails or a conflict isn't clear-cut, stop and ask the owner.
   - Create the PR: `git push -u origin <branch>`, then `gh pr create --base main`. Say what changed, how it was checked
     and that the owner accepted it. The repo is public, so no personal data in the title, text or screenshots.
5. The "Waypoint PR manager" session reviews every PR, then merges or declines it. Don't merge your own PR, and never push
   to `main` directly. If it's declined, fix the reasons on the same branch, verify, and push again.
6. Merging publishes the site, so the PR manager checks that the deploy run succeeds.
7. After the merge, clean up your own branch: `git worktree remove` it, `git branch -D` it, `git push origin --delete` it,
   and `git pull --ff-only` in the main checkout if that is clean. First check with `gh pr view` that the PR is merged.
   Leave other sessions' branches and worktrees alone.
