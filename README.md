# PS Plus for Android (Unofficial)

An Android app that opens [practiscore.com](https://practiscore.com) with the
[PractiScore Plus](https://github.com/NathanZhengNaixian/practiscore-plus) userscript built in.
No browser extension needed. Not affiliated with PractiScore.

## Build

Open this folder in Android Studio, connect a phone with USB debugging on, and press Run.
From a terminal: `gradlew.bat installDebug` (Windows) or `./gradlew installDebug`.

## Update the userscript

Nothing to do: the app looks for a new `practiscore-plus.user.js` on the `main` branch of its
repository when it opens, at most once an hour, and uses it from the next page on. `mobile.js`
updates the same way from the `main` branch of this repository. **Relaunch app** on **Me** looks at once
and opens the app anew with the newest scripts.

- Only a higher `@version` is downloaded, so raise it with every change.
- A push to `main` reaches every phone. To take a bad version back, push the fix with a higher version.
- Changes to Kotlin, `bridge.js`, `adblock.js`, `features.js`, `register.js`, `me.js`, `dashboard.js` or `matches.js` need a new APK: raise `versionCode` and `versionName`
  in `app/build.gradle.kts`. Replace the bundled userscript then too; it is the fallback without a network.

## How it works

- `MainActivity.kt`: the WebView, sign-in cookie, file export and links to other sites.
- `ScriptStore.kt`: script updates from GitHub.
- `assets/bridge.js`: hands calendar, CSV, backup and picture files to the app.
- `assets/adblock.js`: hides ads. `AD_HOSTS` in `Site.kt` blocks the ad networks.
- `assets/me.js`: reads your name, USPSA number and Class for the app's own page, **Me**.
  What you type there with Edit is used instead.
- `UspsaActivity.kt`, `assets/uspsa.js`: each user reads only their own number. One tap on **Me**
  opens your own page on uspsa.org in a separate WebView, reads Division and Class and saves them after you confirm.
  `UspsaAge.kt`: when the app opens, one short reminder after four weeks and a question after two months.
- `assets/register.js`: on the registration form of a USPSA match, shows your number with a button to fill it in and
  picks your Class when you choose a Division. It never sends the form.
- **Tell me when results are posted** on **Me** (off at first): `ResultsJob.kt` opens your own Dashboard while the app is closed,
  every 30 minutes from 10:00 on the day of your match until three days later, else once a day. A new match under Recent Events
  means its results are posted, and you get a notification. It opens no results page and stops for hours if the site does not
  answer normally. `Results.kt` decides what is new and when to look next, `assets/dashboard.js` reads the page.
  Results that are posted before your last squad is done (three hours after it starts) are held back until then; the
  userscript (0.4.9 or newer) notes that time as `psplus_lastSquads` when you open the Dashboard in the app.
  Android can delay the looks. A match can be missing if you did not register for it online with your account.
- `assets/matches.js`: **My matches** on the Results page, above the search. Place and % are the ones the userscript saved when
  you opened the match.
- `Features.kt`, `assets/features.js`: hides the parts of PractiScore Plus you switched off on **Me**. A new part
  needs its key in both files and shows by itself until then.
- **Divisions I don't like** on **Me** is saved for the userscript as `psplus_hideDivs`. The userscript (0.4.6 or newer) hides
  them in USPSA results and works out the numbers without them.
- `assets/mobile.js`: phone layout for the site's pages.
- `assets/practiscore-plus.user.js`: the unmodified userscript.

The sign-in cookie and saved results stay on the phone. The app has no server of its own and no analytics;
it downloads script updates from GitHub.

## License

GPL-3.0-or-later
