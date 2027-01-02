# Changelog

## Unreleased
- Print notifications (complete, paused, failed, cancelled) and an optional keep-alive service for Android.
- Optional printer-side notification guide (Moonraker notifier).

## 0.1.0 (first public test build)
- Multiple printers, rearrangeable home screen and dashboard tiles.
- Live camera with full-screen pinch zoom, temperatures, print control, files, config editor.
- Interface adapts to what each printer reports; small printer and filament library.
- ZR Ultra S: toolhead colour and material editing with import from the printer screen, per-colour toolhead mapping when starting a print (kept across pause and resume), chamber light control (needs the one-time setup in docs/chamber-light-setup.md).
- Remote access through Tailscale with automatic local-then-remote connection.
