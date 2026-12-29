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
