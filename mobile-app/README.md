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

## Private installable builds

Each app has an `eas.json` preview profile configured for private distribution (Android APK and iOS device build). Before the GitHub build workflow can run:

1. Create/sign in to an Expo account at https://expo.dev/.
2. From each app folder (`mobile-app`, `mobile-app/partner-app`, and `mobile-app/admin-app`), run `npx eas-cli login` and then `npx eas-cli init`. This links that app to its own EAS project and writes its project ID into that app's Expo configuration. Commit those project IDs to GitHub.
3. Create an Expo access token in Expo account settings, then add it in this repository under Settings → Secrets and variables → Actions as `EXPO_TOKEN`.
4. Open the repository Actions tab, choose **KPM Private Mobile Builds**, select Android, iOS or all, and run the workflow.

Android preview builds produce installable APKs. iOS device builds require an Apple Developer account and valid signing credentials; EAS will guide the first-time credential setup. The workflow is manual and does not publish to either app store. Do not submit either build to an app store unless explicitly approved.

## Automated validation

GitHub Actions runs a TypeScript check and exports the Android/iOS JavaScript bundles whenever files under `mobile-app/` change on `premium-homepage`, and on pull requests or manual dispatch. Check the repository Actions tab for the run result. This validates the Expo project; it does not create signed APK/IPA files or publish an app.

## Branding

KPM forest green, warm gold and ivory. App identifier: `com.kpm.customer` for both platform namespaces.
