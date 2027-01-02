# Releasing (maintainer notes)

Releases are built by the **Build Android APK** workflow and published to GitHub Releases.

## One-time setup

### 1. Create a release signing key
The key identifies the app. **Keep it forever and back it up** (a password manager plus an offline copy): if it is lost or replaced, existing users must uninstall and reinstall to update. Never commit it (`*.jks` is already in `.gitignore`).

```
keytool -genkeypair -v -storetype PKCS12 -keystore zr-release.jks -alias zrcontrol -keyalg RSA -keysize 2048 -validity 10000
```
`keytool` ships with the JDK. Choose a strong password and remember the alias (`zrcontrol` above).

### 2. Add four repository secrets
Encode the key file, then add the secrets in **Settings > Secrets and variables > Actions > New repository secret**.

PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("zr-release.jks")) | Set-Clipboard`
Linux or macOS: `base64 -w0 zr-release.jks`

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the base64 text of the `.jks` file |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_KEY_ALIAS` | `zrcontrol` (or the alias you chose) |
| `ANDROID_KEY_PASSWORD` | the key password (the same as the keystore password for PKCS12) |

### 3. Repository settings
- **About** (gear icon on the repo home page): add a description and topics such as `klipper`, `moonraker`, `fluidd`, `3d-printing`, `react-native`, `expo`, `android`.
- **Settings > General > Features:** turn on **Issues** and **Discussions**.
- **Issues > Labels:** make sure `bug`, `enhancement` and `compatibility` exist (the issue forms apply them).
- **Settings > Code security:** turn on **Private vulnerability reporting** (SECURITY.md points to it).
- **Settings > Actions > General:** allow Actions, and keep workflow permissions at the default (the workflow asks for the access it needs).

## Publishing a version
1. Update `CHANGELOG.md`.
2. Tag and push. Use a suffix such as `-beta.1` for test versions (they are marked pre-release):
   ```
   git tag v0.1.0-beta.1
   git push origin v0.1.0-beta.1
   ```
3. Watch **Actions > Build Android APK**. When it finishes, the release appears under **Releases** with the APK, a `.sha256` checksum, and the signing certificate fingerprint in the notes.

Tag builds fail on purpose if the signing secrets are missing, so a public release is never signed with the debug key. Running the workflow by hand (**Run workflow**) makes a pre-release "Test build"; without the secrets it is debug-signed and cannot update a signed release.

The Android version code is the workflow run number, so each newer build can update the previous one as long as it is signed with the same key. The package ID is `io.github.hiltpatr.zrcontrol`; do not change it after release.

## Local build
`npm run build:apk` builds on your own machine (JDK 17 and Android SDK). To sign it with your key, set `ZR_KEYSTORE_FILE`, `ZR_KEYSTORE_PASSWORD`, `ZR_KEY_ALIAS` and `ZR_KEY_PASSWORD` in the environment first; otherwise it is debug-signed.
