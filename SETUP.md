# Moving the Gear Library to its new address

These steps are for Bill. They connect the new site, **https://borrow.splitrockoutdoors.ca**, to your Google Sheet. Your current app keeps working the whole time, and both use the same Sheet, so anything you do in the new one is real.

## Part 1: Update the script

1. Make a backup: open your Sheet and choose **File > Make a copy**.
2. Open your Apps Script project (**Extensions > Apps Script** in the original Sheet, or from script.google.com).
3. Add a new script file (**+ > Script**), name it `Web`, delete what's in it, and paste in everything from [Web.gs](apps-script/Web.gs).
4. Replace everything in these four files with the new versions:
   - [Code.gs](apps-script/Code.gs)
   - [Api.gs](apps-script/Api.gs)
   - [Membership.gs](apps-script/Membership.gs)
   - [Feedback.gs](apps-script/Feedback.gs)
5. If `TemporaryFeedbackSetup` is still there, delete it.
6. Leave every other file alone, including all the HTML files. The old address still needs them.
7. Save everything. Then choose **Deploy > Manage deployments**, press the pencil, and check two things:
   - **Execute as** is **Me**.
   - **Who has access** is **Anyone**. "Anyone with Google account" won't work, because the new site connects without a Google login. The app still checks every member itself.
8. Under **Version**, choose **New version**, then **Deploy**. Don't use "New deployment", which would change the address.

**Copying a file from GitHub:** open the link, then press the copy button at the top right of the code.

**If you've changed the script since v1.8.1,** stop and tell Tim, because these files would undo those changes.

## Part 2: Allow the new address for Maps and Drive photos

You can skip this if your keys have no website restrictions.

1. Go to https://console.cloud.google.com/apis/credentials and choose the project your app uses.
2. Open each API key your app uses: the one for Maps, and the one for choosing photos from Google Drive.
3. If **Websites** is selected under "Application restrictions", add `https://borrow.splitrockoutdoors.ca/*` and save. Leave the addresses already there.

Sign-in needs no changes.

## Part 3: Try it

Open **https://borrow.splitrockoutdoors.ca** and check:

- [ ] You can sign in. After Google, press **Continue**.
- [ ] Your gear, photos and reservations are there.
- [ ] You can edit one of your own items and save it.
- [ ] You can add a photo from Google Drive, and pick a meeting place on the map.
- [ ] A test feedback card arrives.
- [ ] On your phone, **Install the app** works, and it opens from its icon.
- [ ] In airplane mode, the installed app still opens and shows the saved copy.

If sign-in says the library can't be reached, check step 7 again.

## Part 4: Switch everyone over

Do this once you're happy with it.

1. In Apps Script, open **Project Settings** (the gear) and scroll to **Script Properties**.
2. Add a property named `USE_NEW_SITE` with the value `yes`, and save.

From then on, emails link to the new site, and the old address shows a page that sends people there. Invitations you already sent still work. To switch back, delete the property.

Leave `WEB_APP_URL` as it is. Sign-in needs it.

## Good to know

- **Staying signed in:** the app remembers you for up to 6 hours, even if you close it. After that you sign in again.
- **Offline:** the last thing you loaded is saved on your device, including contact details for your own reservations. Signing out deletes it. On a shared computer, always sign out.

## Changing the app with ChatGPT

1. Accept the GitHub invitation from Tim. It comes by email.
2. In ChatGPT, open **Codex** and connect your GitHub account. Choose the `timothyjrobinson-SRO/borrow` repository. Online, Codex needs a paid plan. On the free plan, you can use Codex on your computer.
3. Ask for one change at a time, and start with: "Read AGENTS.md first, then…"
4. When it's done, it creates a pull request, which is a proposed change. Open it on GitHub and press **Merge** to publish it.
5. If it changed anything in `apps-script/`, paste those files into Apps Script and deploy a new version, as in Part 1. Merging doesn't do that for you.

To undo a change, open its pull request on GitHub and press **Revert**.

## v1.12 coordinated deployment (schema 20)

Do not merge the page until Bill has deployed the compatible backend. Make a copy of the live Sheet first. No existing columns are deleted, renamed or reordered.

1. Merge the backend-only PR after code review. In the live Apps Script project, replace the whole contents of the nine changed files from main: Api.gs, Auth.gs, Code.gs, DrivePicker.gs, Inventory.gs, Membership.gs, Reservations.gs, Schema.gs, Web.gs. Verify Gear Shed Script Properties remain unchanged and save.
2. In the editor, select **runMigrationV20** and Run. The expected log is SUCCESS: schema 20. It appends Inventory.custodyJson and custodyMoveJson, Reservations.pickupCustodianId, returnCustodianId and returnCustodyState, and Members.profilePhotoId. Existing stock and loans default to the registered owner. If migration reports an unexpected header or data, stop; don't overwrite it. The older deployed schema-19 script will briefly reject requests after the migration until deployment.
3. As Bill, choose Deploy > Manage deployments > pencil > New version > Deploy. Reuse the existing deployment/address and preserve the existing execute-as and access settings. Review the permissions if Google requests them. Sign in, load photos, and test the planner link using the existing v1.11 page before merging the page PR.
4. Update the frontend branch to the latest main, retest, then merge the frontend. Test Home, Dashboard, date-first basket, owner-only approvals, shared arrangements, delegated returns/condition inspection, custody quantities and movement, profile photos, and installation on a phone.
5. The custom profile photo is private to the lending app; a verified Google account picture is the fallback. Shared custom photos across apps require a separately agreed planner API. Existing installations may need to remove and reinstall the app to refresh their OS icon/name.

Rollback: do not deploy the old schema-19 script after migration without a coordinated data rollback. The page can be reverted independently while keeping the v20 backend. Keep the pre-migration Sheet copy and coordinate any database restoration so new live records are not lost.

### Schema 21 — additional equipment categories (stage 1)

This is a library-only addition; the Trip Planner still reads and writes the original
`category` column. Existing listings keep that category. The additional column starts
empty, and planner/older app saves without the additional categories field preserve them.

1. Make a copy of the live lending library Sheet as a backup.
2. After this backend PR is merged, replace the complete `Schema.gs`, `Code.gs`,
   `Inventory.gs`, and `Api.gs` files in the live Apps Script project with the versions
   from main. Save all four files.
3. Select and run `runMigrationV21` from the editor. It checks existing headers and
   refuses to overwrite unrelated cells; proceed only after the success message.
4. Immediately deploy a new version of the existing deployment (Manage deployments,
   pencil, New version, Deploy). Do not create a new deployment. Use the library owner's
   account. The old deployed script expects schema 20, so the library may be temporarily
   unavailable between migration and deployment.
5. Check that you can sign in, open an existing listing, and update/list a Gear Shed
   item. The category selector is a separate frontend release after this check.

The existing category remains the primary category for the Planner and category analytics
so inventory and loans are not counted twice. Extra categories will be used for library
catalogue browsing and filtering. No changes to the Trip Planner project are required.

### Schema 22 — missed pickup and cancellation requests (stage 1)

1. Copy the live Sheet as a backup.
2. Merge the backend PR. Replace and save the complete `Schema.gs`, `Code.gs`,
   `Reservations.gs`, and `Api.gs` from main in the existing live Apps Script project.
3. Run `runMigrationV22` in the editor. It only appends four cancellation-tracking
   columns to Reservations; existing rows remain unchanged. Proceed only on
   SUCCESS: schema 22. Stop if a header or occupied target is reported.
4. As the library owner, immediately deploy a new version of the existing deployment
   (Manage deployments > pencil > New version > Deploy). Keep permissions and URL
   unchanged. Requests may briefly fail between migration and deployment.
5. Verify sign-in, existing reservations, listings and Gear Shed integration with the
   current website before merging stage 2. The new controls are not visible yet.
   Missed pickup notifications may begin once the reminder trigger runs.
6. Do not restore the old schema-21 script after migrating without a coordinated data
   rollback. The frontend can be reverted independently.

Late cancellation requests reserve the original stock until the owner approves them.
A missed pickup does not automatically cancel the reservation or create a strike.
The owner may reschedule ordinary uncollected pickups after agreeing dates with the
borrower; validated dates replace the old ones and arrangements must be made again.
Direct-transfer bookings require cancellation and a fresh reservation instead.


### Schema 23 — borrower-requested rescheduling and map details (stage 1)

1. Back up the live Sheet. Merge the backend PR.
2. Replace complete files from main in the existing Apps Script project:
   `Schema.gs`, `Code.gs`, `Reservations.gs`, `Api.gs`, `Web.gs`. Save.
3. Run `runMigrationV23` in the Apps Script editor. It appends five blank columns
   to Reservations; existing records and Planner links are unchanged. Proceed only
   on SUCCESS: schema 23. Stop if a header or occupied target is reported.
4. As the library owner deploy a new version via Manage deployments > pencil >
   New version > Deploy. Keep URL and execute-as/access unchanged. Requests may
   briefly fail between migration and deployment.
5. Verify sign-in, existing reservations and Gear Shed integration, then publish
   the separate website stage. Do not restore a schema-22 script after migration.
   No Trip Planner files, keys or configuration need to change.

Reschedule proposals do not reserve the new dates: the original booking remains
active until its owner approves. Approval rechecks eligibility, availability and
borrowing limits and clears the old appointments. Decline/withdraw leave the
original booking unchanged. Direct transfers are excluded. Map details use the
existing browser key with reservation-party authorization; Google-derived names
and addresses are not written to the Sheet.

### v1.19.0 — homepage, lending usability, categories and photo performance

**Two-stage release. The database remains schema 23. Do not run a migration.**

- [ ] Back up the library Sheet and note the current working Apps Script deployment version.
- [ ] Review and merge the stage 1 backend PR.
- [ ] In the existing SRO Gear Library Apps Script project, replace the entire
  contents of `Api.gs`, `Inventory.gs`, and `Reservations.gs` from main, one file at a time.
- [ ] Save. Deploy > Manage deployments > pencil > New version > Deploy, as Bill.
  Keep the established URL, execution identity and access settings. No new scopes.
- [ ] Sign in and check a listing photo, reservations, and a linked Gear Shed item.
- [ ] Review stage 2 (including the proposed six-section desktop navigation).
  Ensure stage 1 is deployed and the stage 2 diff no longer includes unexpected
  backend changes. Merge stage 2 only when satisfied.
- [ ] Wait for GitHub Pages to publish, then close/reopen the site/app and confirm v1.19.0.
- [ ] On a 390 × 844 phone, check pickup/return and Find available gear without scrolling,
  then test date filtering, dashboard and equipment links. Check dark/light on phone
  and desktop. Return to Home twice: the photo should change, not rotate while reading.
- [ ] On desktop, sign out and sign in again: Google authentication should stay in the same tab.
- [ ] With a test equipment listing, check the image waves appear while loading and existing
  photos do not refetch when adding another item. Replace one image, verify only that
  slot updates, and check the linked image still synchronizes with Trip Planner.
- [ ] Check category creation, colour reuse, ordering, renaming and merging on **test**
  categories. A linked primary category must not be renamed or removed until the
  Planner category mapping is coordinated. No gear should be deleted.
- [ ] Verify a core member without an exchange point is directed to their profile
  before opening the listing form; saving an exchange point resumes the listing.
- [ ] Confirm reservation actions appear without More options, and an approved pickup
  can be arranged for a time on the reserved date even if less than 24 hours after
  the original request was submitted. New requests still require date-based advance notice.
- [ ] Check Apps Script Executions and the next reminder run. Mark B-2, B-3, B-5,
  B-6, B-7, B-8, B-9, B-11 and I-1 resolved only after live verification.

The new website still works with the previous backend for ordinary browsing, but
advanced category management and versioned photo caching require stage 1. No
Trip Planner code or settings are changed. For rollback, revert the website PR
first; then use Manage deployments to restore the previous script version if
necessary (no schema change). Category changes already made are data changes:
restoring code does not undo them. Review the backup before restoring any data.
