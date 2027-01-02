# Printer-side push notifications (optional)

The app already sends print alerts itself (see **Notifications** in the README). This guide is an optional add-on for people who want alerts even when the app is closed, the phone is off the network, or a print was started from the printer's touchscreen.

Moonraker can send the alert itself through its `[notifier]` feature, using the Apprise library, to a service such as ntfy or Pushover. The printer sends it, so the app is not involved.

> **Status: written from Moonraker's documented behaviour, not yet tested on a ZR Ultra S.** Check the current Moonraker documentation for the `[notifier]` section (option names and the list of events) before relying on it. Try it on a short print first.

## What it changes on the printer

- One extra Python package (Apprise) inside Moonraker's virtual environment.
- One or more `[notifier ...]` sections added to `moonraker.conf`.

It does not touch Klipper, `printer.cfg`, the macros, the touchscreen software or the firmware. Everything can be undone (see the end).

## What it needs

- The printer must reach the internet (ntfy.sh, Pushover and similar are cloud services). Alternatively run your own ntfy server on your network.
- A free ntfy app (or Pushover) on your phone.
- SSH access to the printer (the same login used in [chamber-light-setup.md](chamber-light-setup.md)).

## Steps

1. **Back up the config.** In the app open the printer's **Config** tab, open `moonraker.conf`; the app saves a backup copy before each save. Or copy it over SSH: `cp ~/printer_data/config/moonraker.conf ~/printer_data/config/moonraker.conf.bak`.

2. **Install Apprise in Moonraker's environment.** Find the environment first, as the folder name can differ on this printer:
   ```
   ls -d ~/moonraker-env ~/*env 2>/dev/null
   ~/moonraker-env/bin/pip install apprise
   ```
   Use the folder `ls` shows if it is not `moonraker-env`. Stop here and ask for help if `pip` cannot download packages.

3. **Choose a private topic name.** With ntfy, anyone who knows the topic name can read and send to it, so make it long and random, for example `zr-print-7f3a9c2e51b8`. In the ntfy phone app, subscribe to that topic.

4. **Add the notifier to `moonraker.conf`** (Config tab, or SSH). Keep the existing content and add at the end:
   ```
   [notifier print_done]
   url: ntfy://YOUR-TOPIC-NAME
   events: complete
   title: Print complete
   body: Your printer finished a print.

   [notifier print_problem]
   url: ntfy://YOUR-TOPIC-NAME
   events: error, cancelled
   title: Print stopped
   body: The print was cancelled or failed. Check the printer.
   ```
   Moonraker can also insert details such as the file name into `title` and `body`; the current Moonraker docs list the available fields. Pushover, Telegram, Discord and email work the same way with a different `url:` (see the Apprise service list).

5. **Restart Moonraker** ("Save & restart Moonraker" in the app's Config tab, or restart the service from Fluidd).

6. **Test.** Send a test message from any computer: `curl -d "test" ntfy.sh/YOUR-TOPIC-NAME`. Your phone should show it. Then run a short print and confirm the alert arrives.

## Avoiding double alerts

If you enable this and the app's own alerts, you will get two notifications per event. Turn off the matching alert types in the app's **Notifications** screen, or leave the app's alerts on only for the "paused" event, which Moonraker's notifier can also send if you add `paused` to its events.

## Security notes

- Do not put passwords, API keys or file contents you consider private in the message text.
- A public ntfy topic is only as private as its name. Use a long random name, or run your own server.
- Never expose the printer itself to the internet to make alerts work; the printer only needs to make outgoing connections.

## Undo

Remove the `[notifier ...]` sections from `moonraker.conf` (or restore the `.bak` copy) and restart Moonraker. Apprise can stay installed or be removed with `~/moonraker-env/bin/pip uninstall apprise`.
