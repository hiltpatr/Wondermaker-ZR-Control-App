# Testing guide

Thank you for testing. The app is young and has only been tried on one printer, so your feedback matters. **Test on a printer you can watch**, keep your hand near the emergency stop, and start with short prints.

## Install
1. On your Android phone open the repository's **Releases** page and download the newest `.apk`.
2. Open it. If Android asks, allow *Install unknown apps* for your browser.
3. If Android says the app cannot be updated, uninstall the older copy first (your printer list is stored on the phone and will be lost).

To check the download, compare its SHA-256 with the `.sha256` file on the release.

## First run
1. Add your printer: its home-network IP (the address you use for Fluidd) and port 80. Pick a printer model if it is listed.
2. Open the printer and check the dashboard shows temperatures and the camera.

## What to try
- Temperatures, homing, jogging, fans.
- Camera: live view and full screen with pinch zoom.
- Files: thumbnails, starting a short print, pause, resume, cancel.
- Multi-toolhead printers: colour and material editing, the colour-to-toolhead selectors, and a short two-colour print with a pause and resume.
- Notifications (home screen > Notifications), with the phone locked.
- Away from home (optional): Tailscale, see the README.

## Reporting
Open an issue from the Issues tab: a **Bug report** for problems, a **Printer compatibility report** to tell us what works on your printer. Please include the app version, printer and firmware, and steps to reproduce.

If the app closes by itself, a crash log helps. With USB debugging on:
```
adb logcat -c
# reproduce the problem
adb logcat -d *:S ReactNativeJS:V AndroidRuntime:E
```
Do not post passwords, API keys or your public IP address.
