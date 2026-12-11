# Android App

The Android app is the whole MasterSelects editor packed into an app for Android phones and tablets. It starts without internet, so you can cut on a train or in a theatre without Wi-Fi.

**You need:** an invitation to the test group on Google Play. The app is not public yet; on other phones use the editor in the browser. Android 10 or newer; how smooth it runs depends on the phone's graphics chip and its Android System WebView.

<!-- picture pending: kind=editor-shot; shows=the Android app on a phone in landscape with a project open: preview, timeline and the Export panel, the system bars kept clear; callouts=1 Preview, 2 Timeline, 3 Export; state=MasterSelects Android app (debug build is fine) on a real phone, a small project with two clips, offline; caption=1 — Preview. 2 — Timeline. 3 — Export: the file goes to a place you choose and can be shared. -->

**Use it for:** cutting on the go · checking a cut on a tablet · working where there is no internet.

1. Install the app from the Google Play test link.
2. Open it. The editor starts from the phone, without a download.
3. Create a project, import your clips and edit in the **Preview** and **Timeline** as in the browser, then **Export**.

**Tip:** sign in only when you want cloud AI. Editing, effects and export work without an account.

## What works without internet

Editing, playback, effects and export all run on the phone, including the FFmpeg export formats. You need a connection for signing in, credits, cloud AI, media search, AI models that are downloaded from the web, and this documentation.

## Projects

On **Android 17**, with an up-to-date Android System WebView, you can pick a folder for a project, as on a computer. On older Android versions projects are stored inside the app.

- Projects inside the app disappear when you uninstall the app or clear its data. Keep a copy elsewhere: [Gather project files](./Gather-Project-Files.md).
- The app and Chrome on the same phone keep separate projects and separate sign-ins. Installing the app does not move or delete what you made in Chrome.
- Moving a project to another place means importing its media again.
- Android does not let apps pick the top of the phone's storage or some system folders.

## Export and share

An export opens Android's save screen, where you choose the place and the name. When it is saved, **Export saved** offers **Share** to send it on.

Keep the app open and the screen on while it exports: the app keeps the screen awake by itself, but Android may stop it in the background or under memory pressure. A cancelled or failed export removes the half-written file where Android allows it.

## Signing in

The app signs in by email; Google sign-in is not offered.

1. Open sign-in and press **Send link**.
2. Open the link in the email. If Android offers MasterSelects for it, choose the app.
3. If it opens in the browser instead, copy the link, choose **Open email sign-in link** in the app and paste it.

Purchases and plan changes are not available in the app. Credits you already have can be used.

## Limits

- **Back** asks **Leave editor?** before it closes the app. Save first: an export stops when you leave.
- Camera and microphone ask for permission when you first use them.
- There is no [Native Helper](./Native-Helper.md) on Android, so no [video downloads](./Download-Panel.md).
- 4K, many video layers at once and large exports depend on the phone. The app has been tried on a Pixel 10 Pro with Android 17; other phones, especially other graphics chips, may behave differently.
- For the touch layout made for phones, see [Phone Editor](./Phone-Editor.md).

## Technical details

The app is a WebView around the built editor (`android/`, package `com.masterselects.app`, minimum API 29, target API 37). Bundled assets, file picker, export writer, review sign-in, build, signing and tests: [Android app internals](./Android-App-Internals.md).
