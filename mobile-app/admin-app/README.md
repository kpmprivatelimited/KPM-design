# KPM Admin Mobile App

Separate React Native + Expo administrator app for KPM marketplace operations.

## Run locally

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go, or use an Android/iOS simulator. This is source code for private development and testing; it is not published to either app store.

## Included preview modules

- Admin sign-in layout: email/mobile + password, followed by OTP UI
- Overview metrics and operational attention list
- Business partner review queue
- Customer management, product moderation, orders and delivery
- Payments and settlements, offers and banners
- WhatsApp/support inbox, call history and complaints
- Reports, admin roles, permissions and audit settings

All records and actions are demonstration UI only. Authentication, OTP delivery, approvals, messaging, calls, payments and marketplace data require the future KPM backend. The temporary preview entry must be removed after secure authentication is configured and tested.
