# ZR Control

A native iOS/Android app (Expo SDK 58 + React Native + Expo Router) for the **WonderMaker ZR Ultra S**
and any other Klipper printer running **Moonraker/Fluidd**. It talks to the same Moonraker API that Fluidd uses.

> Unofficial community project. Not affiliated with or endorsed by WonderMaker, SainSmart, Fluidd or Klipper; product names belong to their owners. It is in **public testing**: it has been tried on one ZR Ultra S, so use it on a printer you can watch.

## Download

Get the latest APK from the [**Releases**](../../releases) page (Android, about 2 minutes):

1. Open **Releases** on your phone and download the newest `.apk` (the `.sha256` file is its checksum).
2. Open the file and allow *Install unknown apps* for your browser if Android asks.
3. Add your printer: its home-network IP (the one you use for Fluidd) and port 80.

Step-by-step testing notes are in [docs/TESTING.md](docs/TESTING.md). Found a problem or have it working on another printer? Please [open an issue](../../issues/new/choose). Questions and ideas go in Discussions. See [CONTRIBUTING.md](CONTRIBUTING.md) to help, and [SECURITY.md](SECURITY.md) for privacy and safety notes. The app has no analytics and talks only to the printers you add.

## Build it from source

The app is a normal native Android app (it does not depend on Expo Go). To just install it, use the Download section above.

**Build it yourself (recommended).** You need Node, JDK 17 and the Android SDK (Android Studio installs the last two).
```bash
npm install --legacy-peer-deps
npm run build:apk            # add  -- --clean  to regenerate android/ from app.json
adb install -r android/app/build/outputs/apk/release/app-release.apk   # or copy the APK to the phone
```
After you change code, run `npm run build:apk` again and reinstall (`-r` keeps your saved printers). Do not hand-edit `android/`; it is generated from `app.json`.

**If the app closes by itself**, capture the error while you reproduce it (USB debugging on):
```bash
adb logcat -c
adb logcat *:S ReactNativeJS:V AndroidRuntime:E
```
Paste the lines that mention `ReactNativeJS` or `FATAL EXCEPTION`.

**Other ways to get an APK:** the **Build Android APK** GitHub Action (Actions tab, Run workflow; the APK lands on the Releases page) or `npx eas-cli@latest build --platform android --profile preview`. Expo Go still works for quick UI experiments (`npx expo start`), but the APK is the tested path.

Once installed, add your printer: its LAN IP, port 80. Your phone must be on the same network as the printer, or use the Tailscale steps below.

## Features

| Area | What it does |
| --- | --- |
| **Multiple printers** | Add as many printers as you like and reorder them (Reorder on the home screen). Each card shows live state, progress, temperatures and a light button. |
| **Dashboard** | Arrange the tiles per printer (Arrange tiles at the bottom). Print progress, pause/resume/cancel, live camera (MJPEG stream; snapshot fallback) that opens full screen with pinch-to-zoom, drag and double-tap, bed and chamber temperatures. |
| **Toolheads** | The ZR Ultra S has four toolheads. Tap one to select it (`T0`–`T3`), long-press to set its nozzle temperature. Record what filament is loaded in each (name, material, colour, empty/loaded). |
| **Chamber light** | One switch. The app scans the printer for `output_pin` / `led` / light macros and lets you pick one (or enter your own on/off G-code). Reads the real state back when Klipper reports it. |
| **Start a print** | Browse G-code with thumbnails, time, colours. Choose which toolhead each slicer colour prints on, then start. Upload G-code from your phone. |
| **Control** | Chamber light on/off, home, jog X/Y/Z, speed/flow/fan, run macros, live console, firmware restart, emergency stop. |
| **Configuration** | Edit `printer.cfg`, `moonraker.conf` and other config files, with an automatic backup copy before every save, and *Save & restart*. |
| **Remote access** | Per-printer remote address with automatic LAN → remote fallback. Designed for Tailscale (see below). |

## Run it

```bash
npm install --legacy-peer-deps
npm run build:apk          # build the APK (see "Install on your Android phone")
npm test                  # client tests against a mock Moonraker
npm run typecheck
```

### Building the Android app

There is no `android/` folder or Gradle file in the repo on purpose: this is an Expo project, and Expo generates the native project from `app.json` and the config plugins when you build.

```bash
npm install --legacy-peer-deps
npm run android            # = expo run:android: generates android/ (prebuild), builds with Gradle, installs on a connected device/emulator
```
For a standalone APK: `npx expo prebuild --platform android`, then `cd android && ./gradlew assembleRelease`
(`gradlew.bat` on Windows). The APK is in `android/app/build/outputs/apk/release/`.
You need JDK 17 and the Android SDK (Android Studio installs both). Or skip local tooling: `npx eas-cli@latest build --platform android --profile preview` with `{"build":{"preview":{"distribution":"internal","android":{"buildType":"apk"}}}}` in `eas.json`.
After adding a native library (e.g. `react-native-webview`), re-run `npx expo prebuild --platform android --clean` or `npm run android`.

Rotating the phone is allowed (the camera's full-screen view works best in landscape). If you already have a generated `android/` folder, run `npx expo prebuild --platform android --clean` once so the new orientation setting is applied.

Release builds: `npx eas-cli@latest build --platform android` (or `ios`). Change the bundle id/package in `app.json` first
(`com.example.zrcontrol`). Plain HTTP to printers is allowed on both platforms, because home printers rarely have certificates.

## Adapts to each printer

The app works out what a printer can do from the Klipper objects it reports, so the interface only shows what applies:

- One toolhead: no toolhead selection or filament-to-toolhead mapping; the Dashboard shows a single "Nozzle" tile and Settings shows "Loaded filament".
- Several toolheads or a toolchanger: tool selection, per-toolhead filament labels, and the remap step when starting a print.
- No chamber light found: the light tile and Control card are hidden (you can still configure one in Settings).
- No camera, no heated bed or chamber sensor, no part fan, or no macros: those tiles and controls are hidden.

Pick a model when adding a printer (optional) for sensible defaults before it first connects. Live detection always overrides the model. The built-in library of printers and filament temperature ranges is original, approximate data, not copied from OrcaSlicer (its profiles are AGPL-3.0, this repo is MIT). Treat filament temperatures as starting points and check your spool.

## Toolhead mapping on the ZR Ultra S

The printer keeps its own table of which toolhead each slicer tool uses (`box_modify_t0` to `t3` in Klipper's saved variables, plus `_backup` copies restored after a pause). The touchscreen's filament recap writes that table. When the app sees it, it sets the same table before starting a print instead of rewriting any G-code, so the original file is started as-is. The printer clears the table itself when a print ends or is cancelled. The printer also resets the live table to identity when a print pauses, heats the tools with that identity table on resume, then restores the live table from its `_backup` values. So before Resume the app rewrites only the `_backup` values with the mapping it set for the running print (changing the live table at that point would make Resume heat the wrong heaters). Other printers without that table still use the G-code rewrite described below.

### Mapping file colours to toolheads

When you start a print, the app reads the end of the G-code file, where Orca, Bambu and Prusa slicers write `filament_colour`, `filament_type` and `filament used`. It shows one row per colour the print actually uses, each with a toolhead selector, and **Auto-match** picks the closest loaded colour (and material family) for every row. A warning appears if a chosen toolhead holds a different material than the file expects. If a file has no such comments, the app falls back to Moonraker's metadata, and then to a single tool.

## Chamber light on the ZR Ultra S

The ZR Ultra S light is switched by the touchscreen software, so it needs a one-time setup on the printer before the app can control it: [docs/chamber-light-setup.md](docs/chamber-light-setup.md).

## Filament colours and materials on the ZR Ultra S

Tap the pencil button on a toolhead tile to set its material, colour, name, loaded state and nozzle temperature. This is saved on the printer (Moonraker database), so all your phones agree. The touchscreen keeps its own copy in `tmt1.ini` and does not re-read it while running, so it cannot pick up changes made in the app. The toolhead tile has a **Sync** button, and Settings an **Import colours & materials from printer screen** button, that copy the touchscreen's values into the app (one way, read only; on other printers Sync re-reads the shared copy saved on the printer). The colour and material tables were read from system image 1.1.21; colours 16 to 20 are special finishes with unconfirmed names.

## Notifications

Open **Notifications** at the bottom of the home screen.

- **Print alerts:** the app notifies you when a print completes, pauses (including pauses caused by an error), fails or is cancelled. Each type can be switched off. Alerts are sent only while the app is not on screen, and only for printers the app is connected to. Android asks for notification permission the first time you turn alerts on.
- **Keep watching while I use other apps:** turns on an Android foreground service. While a print is running it shows a small ongoing notification and keeps the connection to the printer alive with the phone locked. It stops by itself when the print ends. Android only lets it start while the app is on screen, so open the app once after the print starts. A print started from the printer's touchscreen while the app is closed is not watched.
- If alerts stop arriving, set the app's battery usage to **Unrestricted** in the phone's settings. Some phone makers stop background apps aggressively.

For alerts that work with the app closed, see the optional [printer-side notifications guide](docs/printer-side-notifications.md) (untested on the ZR Ultra S).

Notifications use `react-native-notify-kit` (it needs the compiled APK, not Expo Go). The foreground service is declared with the `specialUse` type in `app.json`.

## Adding your printer

1. Add printer → enter the IP you use to open Fluidd, port **80** (Fluidd's nginx also serves the Moonraker API; use 7125 to talk to Moonraker directly).
2. **Test connection**, then **Add printer**.
3. Open the printer → **Settings**: pick the chamber light and record your filament.

If Moonraker rejects the app, your network isn't in its `trusted_clients`. Either add it (Config tab → `moonraker.conf`) or paste the
printer's API key into the app. The in-app "How do I connect when I'm away" page has the exact snippet.

## Remote access with Tailscale

1. Install Tailscale on your phone.
2. On an always-on machine at home (PC, NAS, Raspberry Pi) run `tailscale up --advertise-routes=192.168.1.0/24` (use your own subnet) and approve the route in the Tailscale admin console. Nothing needs installing on the printer.
3. In the app, set the printer's **Remote address** (usually the same LAN IP) and leave *Connect via* on **Auto**. The app tries the LAN first (3 s), then the tunnel.
4. Add `100.64.0.0/10` and your LAN to `trusted_clients` if Moonraker refuses the tunnel connection.

Don't forward ports 80/7125 to the internet.

## How tool selection works (read this)

Klipper tool changers decide which toolhead prints with `T0`, `T1`… commands inside the G-code. Slicer "colour 1" is `T0` in the file.

* **Same as slicer** (default): the file is started as-is.
* **Different toolhead**: the app downloads the file, rewrites the tool numbers (`Tn` lines, `M104/M109 … Tn`, `SELECT_TOOL`, `INITIAL_TOOL=`, `REFERENCED_TOOLS=`), uploads the copy to `app_remapped/` and starts the copy. Your original is never modified. A single-colour file with no tool commands gets a `Tn` line after its `START_PRINT`.

The rewrite is covered by unit tests, but **how the ZR Ultra S's own start macro picks its first tool is not public**, so do a short test print with a remapped file before relying on it. Delete `app_remapped/` files from Fluidd whenever you like.

## Things I could not verify without the printer

* WonderMaker's exact object names. The chamber light, toolheads and macros are discovered from what the printer reports (`printer.objects.list`) and can be overridden in Settings.
* Tool numbering: the app uses `toolchanger` / `tool Tn` objects when present and otherwise `extruder`, `extruder1`, …
* Camera: uses Moonraker's webcam list. Live view needs an MJPEG stream (default in Fluidd); WebRTC/HLS webcams open as a page and may behave differently. Switch to Snapshots if the live view stays black.

## App icon

The icon is an original, generic printer illustration (four toolheads, "ZR" on the front panel), not the manufacturer's artwork. Edit and regenerate it with `python3 scripts/generate-icons.py` (needs Pillow); it rewrites the files in `assets/`.

## Layout

```
src/api        Moonraker client, websocket connection, discovery, G-code remapper
src/store      Printer list (AsyncStorage), API keys (SecureStore), filament slots
src/app        Screens (Expo Router): index, add-printer, remote-access, printer/[id]/{index,control,files,config,settings}
tests          Mock Moonraker server + tests
```
