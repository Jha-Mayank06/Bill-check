# Bill Check Android app (Expo)

One app for Admin, Cashier and Driver; each sees their own screens after login.

- `EXPO_PUBLIC_API_URL`: the API address. If it is empty (or `EXPO_PUBLIC_DEMO=true`), the app runs in
  **demo mode** with sample data and demo logins (`ADM001`, `CSH001`, `DRV001`, password `demo1234`).
- Run: `npm run start -w @bill-check/mobile`, then scan the QR code with Expo Go, or press `w` for web.
- Web preview build: `EXPO_PUBLIC_DEMO=true npx expo export --platform web`.
- APK: `npx eas-cli@latest build -p android --profile production` (set the real API address in
  `eas.json` first; needs the shop's Expo account). `--profile demo` builds a demo APK for training.
