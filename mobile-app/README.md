# KPM Customer Mobile App

Cross-platform React Native + Expo app source for Android and iOS.

## Current stage

- Customer-facing mobile UI prototype.
- Source is stored in this repository; it is not published to Google Play or the Apple App Store.
- Authentication, OTP delivery, catalog APIs, checkout, order tracking, chat and calling are UI placeholders until the KPM backend is configured.

## Run locally

Requirements: Node.js 20.19.4 or newer.

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go on a device, or use `npm run android` / `npm run ios` with the required native development environment.

## Build privately

Use EAS Build or a local native build when ready. Android can produce an APK/AAB. iOS builds require macOS/Xcode or an eligible cloud build service. Do not submit either build to an app store unless explicitly approved.

## Automated validation

GitHub Actions runs a TypeScript check and exports the Android/iOS JavaScript bundles whenever files under `mobile-app/` change on `premium-homepage`, and on pull requests or manual dispatch. Check the repository Actions tab for the run result. This validates the Expo project; it does not create signed APK/IPA files or publish an app.

## Branding

KPM forest green, warm gold and ivory. App identifier: `com.kpm.customer` for both platform namespaces.
