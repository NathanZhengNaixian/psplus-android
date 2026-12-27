# PS Plus for Android (Unofficial)

An Android app that opens [practiscore.com](https://practiscore.com) with the
[PractiScore Plus](https://github.com/NathanZhengNaixian/practiscore-plus) userscript built in.
No browser extension needed. Not affiliated with PractiScore.

## Build

Open this folder in Android Studio, connect a phone with USB debugging on, and press Run.
From a terminal: `gradlew.bat installDebug` (Windows) or `./gradlew installDebug`.

## Update the userscript

Replace `app/src/main/assets/practiscore-plus.user.js` with the new release, then raise
`versionCode` and `versionName` in `app/build.gradle.kts`.

## How it works

- `MainActivity.kt`: the WebView, sign-in cookie, file export and links to other sites.
- `assets/bridge.js`: hands calendar, CSV and backup files to the app.
- `assets/adblock.js`: hides ads. `AD_HOSTS` in `MainActivity.kt` blocks the ad networks.
- `assets/mobile.js`: phone layout for the site's pages.
- `assets/practiscore-plus.user.js`: the unmodified userscript.

The sign-in cookie and saved results stay on the phone. The app has no server and no analytics.

## License

GPL-3.0-or-later
