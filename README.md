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
- Changes to Kotlin, `bridge.js`, `adblock.js`, `features.js`, `register.js` or `me.js` need a new APK: raise `versionCode` and `versionName`
  in `app/build.gradle.kts`. Replace the bundled userscript then too; it is the fallback without a network.

## How it works

- `MainActivity.kt`: the WebView, sign-in cookie, file export and links to other sites.
- `ScriptStore.kt`: script updates from GitHub.
- `assets/bridge.js`: hands calendar, CSV, backup and picture files to the app.
- `assets/adblock.js`: hides ads. `AD_HOSTS` in `MainActivity.kt` blocks the ad networks.
- `assets/me.js`: reads your name, USPSA number and Class for the app's own page, **Me**.
  What you type there with Edit is used instead.
- `UspsaActivity.kt`, `assets/uspsa.js`: each user reads only their own number. One tap on **Me**
  opens your own page on uspsa.org in a separate WebView, reads Division and Class and saves them after you confirm.
  `UspsaAge.kt`: when the app opens, one short reminder after four weeks and a question after two months.
- `assets/register.js`: on the registration form of a USPSA match, shows your number with a button to fill it in and
  picks your Class when you choose a Division. It never sends the form.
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
