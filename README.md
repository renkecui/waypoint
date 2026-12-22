# Waypoint

A private trip planner that runs entirely in your browser. Hosted on GitHub Pages.

- **Travelers:** profiles with home airport, PTO cap and points balances for airline,
  hotel and credit card programs.
- **Trips:** destination cities in order with nights, exact dates or just a length, and
  where each traveler departs from and returns to.
- **Flights:** add the options you find per traveler and direction, compare them against a
  target price, hard cap and connection limit, and lock in a pick.
- **Checklist and notes** per trip.

## Privacy and security

The site is public, but your data is not:

- Everything is stored in **your browser's local storage**. There is no server and no
  database, and the page's Content Security Policy blocks all network requests
  (`connect-src 'none'`). Nothing you enter leaves your device.
- **Optional encryption:** set a passphrase on the Data page and the stored copy is
  encrypted with AES-256-GCM (key from PBKDF2-SHA-256, 600,000 rounds). The key is kept
  in memory only, and the app locks after 15 idle minutes. "Remember on this device" is an opt-in that
  keeps a non-extractable key in IndexedDB (never the passphrase, never a cookie). A forgotten passphrase can't
  be recovered.
- **No passwords.** "Connecting" an airline or hotel account means keeping its balance
  and an optional member number (shown masked), plus a link to the program's own site.
  Waypoint never asks for or stores account passwords.
- **No tracking:** no analytics, cookies, third-party scripts or web fonts.
- **Backups:** download a backup file (encrypted when a passphrase is set) to move data
  between devices.
- Everything loaded from storage or a backup file is validated and length-limited, and
  all text is HTML-escaped when shown.
- The repo contains only code and made-up sample data.

Browser storage is shared by every page on the same origin. On GitHub Pages that's
`<user>.github.io`, which all of the owner's project sites share, so turn on encryption.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # outputs dist/
```

Pushing to `main` runs `.github/workflows/deploy.yml`, which tests, builds and publishes
`dist/` to GitHub Pages.

## Layout

| Path | What |
| --- | --- |
| `src/main.ts` | Router and event handling |
| `src/store.ts` | Local storage, encryption, backups |
| `src/crypto.ts` | AES-GCM and PBKDF2 helpers (Web Crypto) |
| `src/validate.ts` | Cleans every piece of loaded data |
| `src/views/` | Trips, travelers and privacy screens |
| `src/data/` | Loyalty programs, offline city and airport lists, sample data |
| `vite.config.ts` | Build config and the Content Security Policy |
