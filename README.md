# Waypoint

A private trip planner. Log in on any device and see the same trips. Hosted on GitHub Pages,
with accounts and storage on Firebase's free plan.

- **Travelers:** profiles with home airport, PTO cap and points balances for airline,
  hotel and credit card programs.
- **Trips:** destination cities in order with nights, exact dates or just a length, and
  where each traveler departs from and returns to.
- **Transport:** flights and trains in one place. Add the options you find per traveler and direction, compare them against a
  target price, hard cap and connection limit, and lock in a pick.
  Add other flights too, such as between cities, and tick each one off once it's booked.
  Travelers on the same flight or train share one card, and editing it adds or removes people.
- **Hotels:** add stays per city with dates, price or points, tick them off when booked, and
  see which nights still need one.
- **City pages:** hotels, transport, notes, things to do and places to eat for each stop, with links
  that open in Google Maps or Apple Maps. Import saved places from Google Takeout files or pasted
  links and names; they're sorted into the trip's cities on your device.
- **Costs:** a ledger of what's locked in or booked, with a running total, for everyone or one
  traveler.
- **Calendar:** cities, flights, trains and hotels by week and by day. Add the trip to Google or Apple Calendar with a
  private link that keeps itself up to date, or download it as a file.
- **Checklist and notes** per trip, on one page.
- **Edit by chat:** ask for a change in plain English on your own trips, see exactly what it would do,
  then apply or cancel it. 20 requests a day per person.

## Privacy and security

The site is public, but trips are not:

- Each account's data is one Firestore document. `firestore.rules` lets only that account
  read or change it. The owner of the Firebase project can still see stored data.
- **Sharing:** a trip's link opens an invitation (`invites/{id}`, a random 10-character code; the
  title in the link is only a label) with
  only its title, dates and travelers' names. Someone who logs in can ask to join and say which
  traveler they are, or give their name if they aren't listed. The view-only copy of the trip
  (`shares/{id}`) opens only for people the creator accepted who are travelers on the trip;
  `firestore.rules` enforces that. Taking a traveler off the trip closes it for them. The copy leaves out points, member
  numbers and preferences and is updated with every save. The creator sees each person's
  email and last visit, and can remove them. Turning sharing off deletes all of it;
  only the bare code is kept (`codes/{id}`, an empty note), so nobody can reuse the link.
- Log in with Google or an email and password. Google login uses Google's own page and a
  one-time check that the answer belongs to the login this tab started.
- Email login goes straight to Firebase. The password isn't kept. Each device stays logged in
  with a token in local storage until you log out.
- New email accounts get a link to verify their address, and the Account page can send it again. Whoever
  accepts a request to join sees when the person's email isn't verified.
- The browser keeps a copy of your data while you're logged in, so edits made offline are
  saved later. Logging out removes it. Browser storage is shared by every page on the same
  origin (on GitHub Pages, all of the owner's project sites).
- If two devices edit at once, changes to different trips are both kept. For the same trip,
  the last one to save wins.
- **Edit by chat:** the request and the trip go to a small Cloudflare Worker (`worker/`), which asks an AI model
  for suggested changes. It checks your login and that your email is verified, keeps count of requests, and keeps and logs nothing of the request.
  Traveler names and emails are swapped for stand-ins first; points balances, member numbers, preferences and notes are never sent.
  `src/edits.ts` checks every suggestion, and nothing is saved until you press Apply.
- **Calendar links:** off until someone turns one on. The browser then writes the trip's calendar (cities and their plans, dates,
  flights, trains, hotels and travelers' names) to the same Worker, at an address with a 160-bit random code, because calendar apps
  can't log in. Anyone with the address can read it. Prices, points, notes and emails are left out. Turning the link off or
  deleting the trip or account removes it. An accepted traveler makes their own link, which their browser updates and
  which it removes once they're off the trip.
- The Content Security Policy allows network requests only to Firebase and that Worker. No analytics,
  cookies, third-party scripts or web fonts.
- Waypoint never asks for airline, hotel or bank passwords.
- Loaded data is validated and length-limited, and all text is HTML-escaped when shown.
- The repo contains only code and made-up sample data.

## Set up Firebase

1. Create a Firebase project with a Firestore database, and turn on email/password login.
2. Publish the rules: `npx firebase-tools deploy --only firestore:rules --project <id>`
3. Register a web app and put its project ID and API key in `src/config.ts`. Both are public
   values; the rules are what protect the data.
   In Google Cloud (APIs & Services > Credentials), limit the key to the site's origin, such as
   `https://<user>.github.io/*`, plus `https://<project>.firebaseapp.com/*` for the password reset
   page and `http://localhost:5173/*` for `npm run dev`. Also limit it to the Identity Toolkit, Token Service and Cloud Firestore APIs.
4. For Google login, turn on the Google provider, add the site's exact address as an authorized
   redirect URI on its web client, and put the client ID in `src/config.ts`.
5. To stop strangers signing up, turn off new sign-ups in the Firebase console once everyone
   has an account.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run test:rules             # checks firestore.rules in a local emulator (needs Java)
npm run emulators              # local Firebase (needs Java), then:
VITE_EMULATOR=1 npm run dev    # use it instead of the real one
npm run build    # outputs dist/
```

Pushing to `main` runs `.github/workflows/deploy.yml`, which tests, builds and publishes
`dist/` to GitHub Pages.

`npm run test:rules` needs nothing from npm. The first run downloads Google's Firestore emulator (64 MB) and checks
its hash. It uses made-up accounts on port 18081 (`RULES_PORT` changes that) and never contacts the real project. Add
`-- <file>` to test another rules file. `.github/workflows/rules.yml` runs it when the rules or these tests change.

## Layout

| Path | What |
| --- | --- |
| `src/main.ts` | Router and event handling |
| `src/store.ts` | Data, login state, sync, backups |
| `src/cloud.ts` | Firebase login and storage calls |
| `src/changes.ts` | Changes that follow a rule, such as deleting a traveler from every trip |
| `src/share.ts` | Share links and what a shared copy contains |
| `src/merge.ts` | Combines edits from two devices |
| `firestore.rules` | Who can read and write what |
| `rules/` | Tests for `firestore.rules` |
| `src/calendar.ts` | What's on each day, and the file calendar apps read |
| `worker/` | Cloudflare Worker for edit by chat and calendar links. Deploy it with `npx wrangler deploy` from that folder |
| `src/places.ts` | Map links, reading saved places, matching them to cities |
| `src/validate.ts` | Cleans every piece of loaded data |
| `src/views/` | Trips, travelers, login and account screens |
| `src/data/` | Loyalty programs, offline city and airport lists, sample data |
| `vite.config.ts` | Build config and the Content Security Policy |
