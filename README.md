# Numa Superstore

Retail research prototype implemented in Flutter, React Native and native Android Kotlin, sharing a Node.js/Express backend and SQLite storage. Features include registration, login, product browsing and search, saved carts, collection checkout, order history and a catalogue-based shopping assistant.

## Source folders

| Component | Location |
| --- | --- |
| Flutter application | Root project, `lib/`, `assets/` and `test/` |
| React Native application | `implementations/react-native/` |
| Native Kotlin application | `implementations/kotlin-android/` |
| Backend, database schema and backend tests | `backend/` |
| Performance collection and analysis tools | `research/` |

## Requirements

Install Node.js 24 or newer, Flutter, Java 17 and the Android SDK. Android Studio provides the SDK and emulator; VS Code can edit Flutter and React Native. Dependencies are recorded in the lockfiles and Gradle configuration. The Android clients require the backend to be running. Android is the evaluated platform; other generated platform folders are not evidence of testing on those platforms.

## Start the backend on Windows

Open PowerShell in the repository and run:

```powershell
cd backend
npm.cmd ci
Copy-Item .env.example .env
npm.cmd start
```

The example selects `CHAT_MODE=catalogue`, which requires no paid AI service. The backend listens on port 3000. SQLite storage is created locally under `backend/data/`; account and order data are deliberately excluded from Git. Register a new demonstration account in an app.

Use `npm.cmd` in PowerShell if Windows blocks the `npm.ps1` script. Leave this terminal running while using any of the clients.

## Run Flutter

Open the repository root in VS Code or Android Studio. Start an Android emulator, then use a second terminal at the repository root:

```powershell
flutter pub get
flutter run
```

## Run React Native

Open `implementations/react-native` in VS Code. Start the Android emulator, then run:

```powershell
cd implementations/react-native
npm.cmd ci
npm.cmd start
```

In another terminal in that same folder:

```powershell
npm.cmd run android
```

## Run native Kotlin

In Android Studio choose **Open**, select `implementations/kotlin-android`, allow Gradle to sync, select the emulator and run the `app` configuration. Android Studio creates machine-specific SDK settings locally.

## Backend address

The Android emulator uses `http://10.0.2.2:3000` to reach the computer's backend. This address is specific to the emulator. A physical phone needs a reachable backend address and suitable network configuration; installing an APK alone does not provide the backend. Kotlin supports the Gradle property `apiBaseUrl`.

## Checks

Backend: run `npm.cmd test` inside `backend`. Flutter: run `flutter analyze` and `flutter test` at the root. React Native: run `npm.cmd test -- --runInBand` and `npx.cmd tsc --noEmit` inside its folder. Kotlin: run `gradlew.bat assembleRelease lint` inside its folder.

These commands describe how to rerun checks; this repository snapshot does not imply that every environment or device has been tested.

## Research scope and limitations

Flutter and React Native form the direct cross-platform comparison. Native Kotlin provides a separate Android reference. `research/` contains collection and analysis source and experimental protocols. Historical measurements apply to the builds and emulator conditions documented in the report; they should not be presented as measurements of every later revision. Raw session logs, local databases and personal report files are excluded from this source upload.

The active assistant uses catalogue rules. Live generative AI integration requires funded provider access and is not validated by the catalogue demonstration. Controlled fixture responses are a separate performance condition, not live AI evaluation.

Stripe integration is prepared but real card payments require merchant configuration, keys, HTTPS and webhook setup. Collection checkout and stored order history do not constitute real payment processing or delivery tracking. Product data and imagery are demonstration material. This is a research prototype rather than a production store.

Keep `.env`, API keys, signing credentials and local account/session/order databases out of version control. The React Native template debug signing key is for local development only.
