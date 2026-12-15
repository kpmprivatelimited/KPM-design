# Free Android app test builds

Run the manually dispatched **KPM Free Android Preview APKs** workflow in the public GitHub repository. It uses standard GitHub-hosted runners and never needs an Expo token or a paid plan. It is intentionally disabled for private repositories to avoid usage costs.

Each app receives a distinct Android package ending in .preview. The Expo prebuild's default test-signing key is used with a bundled release configuration so the APK can run without Metro. The workflow verifies each signature before uploading the APK. It is not a production release, and a future build may need uninstalling if its signing key changes. Only test with non-sensitive information.

Download the APK artifacts from a successful run, extract the zip, and install on Android. These builds are only for internal testing, not Play Store publication. The preview backend remains limited and sensitive operations are not enabled.

For iOS, the existing source and bundle exports do not constitute an installable IPA. iOS simulator testing requires a Mac/Xcode; a physical signed iOS build requires appropriate Apple credentials and provisioning. Do not activate paid services without approval.
