# Android app internals

For developers and agents. User docs: [Android App](./Android-App.md). Releasing to Google Play is a separate maintainer workflow.

## Architecture

`android/` is a standalone Gradle project (Gradle 9.3.1 with distribution SHA-256 check, Android Gradle Plugin 9.1.1). The app `com.masterselects.app` (debug: `com.masterselects.app.debug`) takes its version from the editor's `package.json`, requires API 29 (Android 10) and targets and compiles against API 37. It shows the built editor from `dist/` in one Android WebView. Usable WebGPU and WebCodecs depend on the installed WebView and GPU.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 190" role="img" aria-labelledby="android-arch-title">
<title id="android-arch-title">The WebView loads https://www.masterselects.com; editor files come from the APK's bundled assets, /api calls go to the hosted backend, and a bridge script connects the editor to the native file picker, export writer, screen lock and email sign-in.</title>
<rect class="docs-diagram-clip" x="10" y="55" width="200" height="80" rx="6" />
<text x="110" y="88" text-anchor="middle">WebView</text>
<text x="110" y="108" text-anchor="middle">www.masterselects.com</text>
<rect class="docs-diagram-lane" x="320" y="10" width="200" height="40" rx="4" />
<text x="420" y="35" text-anchor="middle">bundled dist/ assets</text>
<rect class="docs-diagram-lane" x="320" y="75" width="200" height="40" rx="4" />
<text x="420" y="100" text-anchor="middle">/api/* → hosted backend</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="320" y="140" width="200" height="40" rx="4" />
<text x="420" y="165" text-anchor="middle">android-bridge.js</text>
<rect class="docs-diagram-lane" x="580" y="140" width="170" height="40" rx="4" />
<text x="665" y="165" text-anchor="middle">Java: picker, export</text>
<path d="M210 80 L316 30" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M210 95 L316 95" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M210 110 L316 160" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M520 160 L576 160" stroke="currentColor" stroke-width="1.5" fill="none" />
</svg>
<figcaption>Same origin as the website: local files from the APK, the API from the network, native features through the bridge.</figcaption>
</figure>

- **Bundled assets** (`BundledEditorAssets.java`): HTML, chunks, fonts, workers and public runtime assets are copied from `dist/`. A generated inventory records URL, stored file name, MIME type, size and SHA-256; gzip assets keep their compressed bytes through AAPT. Local content is served as `https://www.masterselects.com`, with COOP/COEP headers (real isolation depends on the WebView). `/api/*` goes to the hosted backend. A missing local file answers 404 instead of mixing editor versions; externally hosted models keep their network URLs.
- **Bridge** (`android/app/src/main/assets/android-bridge.js`, installed with `addDocumentStartJavaScript` for the editor origin only): exposes `window.__masterselectsAndroid` (`bundledEditor`, `download`, `openEmailSignInLink`, `setScreenAwake`) and the file and export requests. Native messages are accepted only from the main frame at the exact editor origin (`EditorUrlPolicy.java`); other pages get no file system or JavaScript bridge.
- **File picker** (`EditorFilePicker.java`): keeps the operation the WebView asked for: import, writable file, **Save as** or the folder picker (folder requests carry no MIME filter). Document and tree URIs keep only the grants Android returns. Folder projects need API 37 and a WebView with the File System Access compatibility change; targeting API 36 silently cancels folder requests before the native callback. On Android 16 and below the startup script hides the non-working picker APIs, so the editor falls back to OPFS in the app's WebView profile. Projects are restored by the editor's own project store, not by WebView history.
- **Export writer** (`NativeExportWriter.java`): Blob and data-URL exports go to **Save as**, in acknowledged 256 KiB chunks with a final byte-count check, then **Export saved** offers **Share**. A cancelled or failed save deletes the partial file where the provider supports it. This bounds the transfer copy; the muxer still buffers the finished file.
- **Screen lock** (`src/services/export/exportScreenWakeLock.ts`): Export panel, export dialog, batch export and the phone export hold a lease; Android sets `FLAG_KEEP_SCREEN_ON`, browsers use the Screen Wake Lock API. No background or locked-screen export.
- **Window** (`MainActivity.java`, `EditorChromeClient.java`): rotation keeps the WebView; system bars, cutouts and keyboard get safe insets; Back leaves fullscreen, goes back in WebView history, else asks **Leave editor?**. Camera and microphone permissions are asked on use (`EditorMediaPermissions.java`). Debug builds allow WebView inspection.
- **Account** (`src/components/common/AuthDialog.tsx`, `AccountDialog.tsx`, `AccountDialogHost.tsx`, `src/stores/accountStore.ts`): Google OAuth is hidden (embedded WebView is not supported; it needs a future browser-to-app session handoff). Email sign-in uses **Send link** and the app's **Open email sign-in link** dialog; the server validates the signed, expiring token and sets its session cookie inside the WebView. Purchases, plan changes and the billing portal are disabled ("Purchases are not available in this Android beta. You can use the credits already on your account."), and checkout and portal API calls are refused. Store billing (Play Billing or an enrolled alternative program) is required before enabling purchases.

### Review sign-in (prepared, not enabled)

The server has a review sign-in form at `/api/auth/callback?state=review&token=review` (`functions/lib/reviewerSignInPage.ts`), matching the app's **Open email sign-in link** dialog. These URL values are public markers, not credentials. The form posts a separately generated 256-bit access code; only an explicitly provisioned user can sign in, codes are stored as SHA-256 hashes, and disabling the account or changing its hash ends its sessions. Migration `0029_reviewer_access.sql` must run first.

There is no working reviewer account. New review accounts start disabled. A review session may reach account status, the credit summary, hosted Kie chat and the Normal Path kernel only when both a separately capped `KIEAI_REVIEW_API_KEY` and a distinct `KERNEL_REVIEW_ORIGIN` are configured: the chat route swaps in the review key, Normal Path turns go to the review kernel, which must be pinned to Kie with the same capped key and hold no other paid provider keys. Other cloud AI routes stay blocked. The vendor-side key cap, not app credits, is the hard spend boundary; `reviewerBudget.ts` adds atomic reservations but cannot replace it. Nothing of this is provisioned in production.

## Key files

| File | Role |
|---|---|
| `scripts/android.mjs` | doctor, prepare, build, install, bundle, assetlinks, verify-links |
| `android/app/build.gradle` | ids, SDK levels, version, signing |
| `android/app/src/main/java/com/masterselects/app/` | activity, assets, picker, export writer, URL policy |
| `android/app/src/main/assets/android-bridge.js` | the page-side bridge |
| `src/services/android/androidApp.ts` | editor access to the bridge |
| `scripts/android/prepareEditor.mjs`, `assetLinks.mjs`, `VerifyBundle.java` | bundle preparation, asset links, bundle check |
| `functions/lib/reviewerSignInPage.ts`, `reviewerBudget.ts`, `migrations/0029_reviewer_access.sql` | review sign-in |

### Build

Needs the repo's pinned Node, JDK 17, Android SDK platform 37.0, build tools 36.0.0 or later and platform-tools, with `ANDROID_HOME` set (common per-user SDK paths are found too).

```sh
npm ci
npm run build
node scripts/android.mjs doctor
node scripts/android.mjs build
node scripts/android.mjs install --serial DEVICE_ID
```

`build` packages the existing `dist/`, runs the Android unit tests and lint, builds the debug APK, compares every packaged asset byte for byte and verifies the signature. Outputs: `output/android/MasterSelects-debug.apk` and `output/android/assetlinks.debug.json` (optional development App Links). Rebuild the website after source changes. Only public runtime assets are bundled: no `functions/`, secrets, private kernel, source maps, helper downloads or development media; large optional models are not fetched. For Android Studio run `node scripts/android.mjs prepare` and open `android/`; Gradle fails when the bundle is not prepared.

### Signing

Release builds use `com.masterselects.app` and read the keystore from the environment, never from the repository: `MS_ANDROID_KEYSTORE` (absolute path), `MS_ANDROID_STORE_PASSWORD`, `MS_ANDROID_KEY_ALIAS`, `MS_ANDROID_KEY_PASSWORD`.

```sh
node scripts/android.mjs bundle --version-code 1
node scripts/android.mjs assetlinks --fingerprint SHA256_CERTIFICATE_FINGERPRINT
node scripts/android.mjs verify-links
```

Raise the version code with every release. Outputs: `output/android/MasterSelects-release.aab` and `output/android/assetlinks.json`. For Play App Signing use the **app signing** certificate, not the upload key; merge the statement with existing associations and serve it without redirects at `https://www.masterselects.com/.well-known/assetlinks.json`. Association only enables automatic incoming links; offline start does not need it. Never deploy development certificates as production identities. No command deploys, uploads to Play, bumps the editor version or creates a release. Gradle wrapper and AndroidX keep their upstream licences.

## Contracts and invariants

- One origin: local assets and the website share `https://www.masterselects.com`; a missing asset is a 404, never a network fallback to another editor version.
- The bridge answers only the main frame at the exact editor origin.
- The app never stores credentials and adds no server authentication bypass.
- Purchases stay disabled in the app until store billing exists.
- Not part of the app: an Android Native Helper, unrestricted folders, native screen capture, new hardware codecs, a background export engine. Externally hosted models are not guaranteed offline.

## Tests

- Gradle unit test, run by `build` (`:app:testDebugUnitTest`): `EditorUrlPolicyTest`.
- Vitest, not run by `build`: the bridge tests `tests/unit/androidNativeDownloadBridge.test.ts`, plus `androidAuthDialog.test.tsx`, `androidBilling.test.tsx`, `androidProjectAutoRestore.test.ts`, `phoneExportAndroidGpuStart.test.ts` and `exportScreenWakeLock.test.ts` (screen-lock races).
- Node: `scripts/android/assetLinks.test.mjs` (signing identities and asset links).
- Instrumentation: `EditorFilePickerTest` covers folder, writable-file, save and multi-file requests. From `android/`: `./gradlew :app:assembleDebugAndroidTest`, install `app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk` with `adb -s <serial> install -r`, then with the debug app installed run `adb -s <serial> shell am instrument -w -r com.masterselects.app.debug.test/androidx.test.runner.AndroidJUnitRunner` (`gradlew.bat` on Windows). This keeps the installed app and its data; `connectedDebugAndroidTest` uninstalls it during cleanup.
- Verified on a Pixel 10 Pro (Android 17, WebView 152): folder selection, native video import, explicit save and restoring the saved media after a restart. The Android 16 OPFS fallback is covered by bridge unit tests and still needs a physical device.
- Device acceptance before promising more: offline cold start, project reopening, import, playback, effects, audio and video export and sharing, rotation, denied camera and microphone, email sign-in, one cloud AI request, and both Adreno and Mali GPUs.

## Debugging

- Debug builds allow `chrome://inspect` on the WebView.
- "Could not open this page" ("Cloud services and sign-in need internet access…"): a page failed to load, usually offline; **Back to editor** reloads the start URL. External documentation opens in the browser.
- Folder picker cancels at once: check API level and WebView version (folder projects need API 37 and target 37).

References: [Android local web content](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content), [WebView](https://developer.android.com/develop/ui/views/layout/webapps/webview), [WebGPU compatibility](https://developer.chrome.com/blog/new-in-webgpu-146), [Screen Wake Lock](https://developer.chrome.com/docs/capabilities/web-apis/wake-lock).
