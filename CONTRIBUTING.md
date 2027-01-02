# Contributing

Thanks for helping. This is a community project for Klipper printers, built first for the WonderMaker ZR Ultra S. It is unofficial and not affiliated with WonderMaker, SainSmart, Fluidd or Klipper.

## Ways to help
- **Test and report.** Install a release, try it on your printer and open an issue (bug report, or a compatibility report if it simply works or needs changes). See [docs/TESTING.md](docs/TESTING.md).
- **Improve the docs.** Corrections to setup guides are very welcome.
- **Send code.** Small focused pull requests are easiest to review. Open an issue first for anything big.

## Development
```bash
npm install --legacy-peer-deps
npm run typecheck
npm test
npm run build:apk        # local APK, needs JDK 17 and the Android SDK
```
The app is Expo (SDK 58) with Expo Router; screens live in `src/app/`. The `android/` and `ios/` folders are generated from `app.json` and config plugins, so do not edit or commit them. Use `npx expo install <package>` to add dependencies.

Please run the typecheck and tests before opening a pull request, and add a test for logic you change (see `tests/`).

## Rules for the repository
- **Licence:** MIT. Do not copy code, profiles or assets from projects with an incompatible licence (for example OrcaSlicer's AGPL printer profiles). The printer and filament library is original, approximate data.
- **No manufacturer material.** Do not add the manufacturer's logos, artwork, firmware files or anything that bypasses their encryption or protections. The app icon is original.
- **Printer changes are opt-in and reviewable.** The app must never change printer configuration without the user asking. Anything that needs commands run on the printer belongs in a guide the user reads and runs themselves.
- **Privacy.** The app contains no analytics or tracking and talks only to the printers the user adds. Keep it that way.

By contributing you agree that your contribution is licensed under the MIT licence of this repository. Be kind: see [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
