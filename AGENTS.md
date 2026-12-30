# Instructions for AI assistants

This is the SRO Gear Lending Library: a private app where Split Rock Outdoors members lend each other gear. Bill owns it and is its administrator. Bill and Tim both work on it, each with their own AI assistant. Read this whole file before changing anything.

It moved here from a Google Apps Script web app (v1.8.1). Real members use it, and their data is live.

## How it fits together

| Part | Where it runs | What it does |
|---|---|---|
| The page (everything outside `apps-script/`) | GitHub Pages, at https://borrow.splitrockoutdoors.ca | What people see |
| `apps-script/` | Bill's Google Apps Script project | Sign-in, permissions, rules, emails. The only part that touches the data |
| Google Sheet and Drive folders | Bill's Google account | The data and the gear photos |

It is plain HTML, CSS and JavaScript. There is no build step and no framework. Don't add either unless Bill asks.

| File | What's in it |
|---|---|
| `index.html` | The page's frame, and the order the scripts load in |
| `css/styles.css` | All styles |
| `js/config.js` | Version number and the script's address |
| `js/connection.js` | `rpc()`, which calls the script, and the copy saved for offline use |
| `js/install.js` | The "Install the app" button |
| `js/analytics.js` | Community impact and Analytics |
| `js/feedback.js` | The Ideas & bugs button and board |
| `js/app.js` | Everything else: sign-in, gear, reservations, members, settings |
| `sw.js`, `manifest.webmanifest`, `icons/` | What makes it installable and lets it open offline |
| `maps-policy.html` | The Google Maps terms page |
| `apps-script/Web.gs` | The list of functions the page may call, and sign-in from the site |
| `tests/` | Tests that run without Google |

**Following a click:** a button has `data-act="…"`. The click handler in `js/app.js` picks it up and usually calls `perform('name', details)`. That calls `rpc('action', session, 'name', details)`, which runs `action()` in `apps-script/Api.gs`. The page then reloads its data with `snapshot`.

## Publishing: the most important difference

- **Page files publish by themselves.** Once a change is on the `main` branch, it is live within a few minutes. People may need to close and reopen the app to see it.
- **Files in `apps-script/` do not.** GitHub only holds a copy. Bill has to paste each changed file into his Apps Script project, save, then choose **Deploy > Manage deployments > pencil > New version > Deploy**. "New deployment" would change the address and break the app.

So whenever you change anything in `apps-script/`:

1. Tell Bill exactly which files to paste, and give him those steps.
2. If the page needs the new script, have him deploy the script first, then publish the page.
3. Keep the script working with the page that is already live, because the two never change at the same moment.

## Two people, two assistants

Someone else may have changed the project since your last session, so:

1. **Start from the newest `main`** every time. Never work from files in an earlier chat.
2. **Look at the open pull requests** first. If one touches the same files, tell the person you're working for before you start.
3. **Make each change on its own branch, with a pull request.** Don't push straight to `main`, because that publishes at once. Keep each pull request to one change.
4. **Say in the pull request** what changed, what you tested, and either "Script files to paste: …" or "No script changes".
5. **Just before merging,** bring in the newest `main` again, set `APP_VERSION` one above what is there now, and rerun the tests. If both sides changed the same lines, keep both changes. If you can't, ask.
6. **Never undo or rewrite the other person's work** without asking. Never force-push.

**The script has one source: `apps-script/` on `main`.** Only Bill pastes and deploys it, from `main`, after merging. Nobody edits it only in the Apps Script editor, or the next paste will wipe out that change. If it was edited there, copy the change back here first.

Changes to borrowing rules, permissions, the agreement or the Sheet's columns need Bill's yes, whoever asks for them.

## Before you change something

1. Read the live style guide. It decides how everything looks: https://docs.google.com/document/d/1xecF0heJXdeAbA2nve4p0aEnhpEcZPvFsItUowuQrr0/edit (plain text: https://docs.google.com/document/d/1xecF0heJXdeAbA2nve4p0aEnhpEcZPvFsItUowuQrr0/export?format=txt). If you can't open it, ask Bill for a copy. Don't guess.
2. Read the files you're about to change as they are now, not from an earlier chat.
3. If the request changes a borrowing rule, who can see something, or the Sheet's columns, say what will change and wait for a yes.

## Rules to keep

**Safety**
- This repository is public. Never put in passwords, API keys, members' names, emails or phone numbers, or anything copied from the Sheet. Keys live only in the Apps Script project's Script Properties.
- The server decides who can do what. Hiding a button is never enough. Every function in `SITE_CALLS` must check the session with `member_(session)`, and check the role or ownership too.
- Don't add a function to `SITE_CALLS` unless the page needs it.
- Escape anything people typed with `esc()` before putting it in HTML.
- Don't weaken sign-in. The one-time code and the browser's own key are both needed on purpose. The comment in `js/app.js` explains why.
- Gear photos and feedback pictures stay private in Drive. Always fetch them through the script.

**Data**
- Don't rename, reorder or remove Sheet columns. The order in `SCHEMA` (`apps-script/Schema.gs`) must match the Sheet exactly. New columns go at the end and need a one-time migration function, like `migrateToV18_` in `Code.gs`. Bill makes a copy of the Sheet first.
- Never edit a published borrowing agreement. Publish a new version in Settings.
- Anything that changes data must run inside `lock_()`. `action()` already does this.
- Reservation dates are plain `YYYY-MM-DD` text, and times are shown in Toronto time.

**The page**
- This app has its own logo: the pink gear over water in `icons/`. Use it instead of the round SRO logo the style guide mentions. If an icon changes, raise the `?v=` number where it's used, so browsers fetch the new one.
- Keep it working at 390 px wide, with no sideways scrolling, and by keyboard.
- If you add or rename a file that `index.html` uses, add it to `FILES` in `sw.js`, or the app won't open offline.
- `sw.js` always tries the newest files first. Don't change it to use saved files first, or members will get stuck on old versions.
- The offline copy is read-only. Don't queue changes made offline: two people could book the same gear.
- Raise `APP_VERSION` in `js/config.js` with every published change. Small fixes raise the last number, new features the middle one.

## Testing

```
for t in tests/*Test.cjs; do [ "$t" = tests/SiteTest.cjs ] || node "$t"; done
npm install playwright && npx playwright install chromium && node tests/SiteTest.cjs
```

The first line needs only Node. `SiteTest.cjs` opens the real page in a browser against stand-ins for Google. It covers phone and computer sign-in, installing, offline use and guest limits. Don't commit `node_modules`, `package.json` or `package-lock.json`.

Run them before you publish, and add a check for whatever you changed. If you can't run them, say so. These need a real try by Bill, because they can't be tested without Google: signing in, emails, Google Drive photos and the Maps picker.

## When you finish

Tell the person you're working for, in plain language:

1. What changed, and the new version number.
2. Whether Bill has to paste anything into Apps Script, and which files.
3. What you tested, and what they should try themselves.

Work on one request at a time, and keep changes small enough to undo. If something goes wrong after publishing, undo the last commit on GitHub (`git revert`), and tell Bill if the script needs to go back too.
