# Turn the chamber light on and off from the app (ZR Ultra S)

On the WonderMaker ZR Ultra S the chamber light is switched by the touchscreen software, not by Klipper. That is why Fluidd and this app have no light button out of the box. This guide adds two small Klipper macros, `CHAMBER_LIGHT_ON` and `CHAMBER_LIGHT_OFF`, that flip the same pin the touchscreen uses. The app finds them on its own.

- Time needed: about 15 minutes.
- You need: the printer on your network, its SSH login (from WonderMaker's documentation: user `t13dp`, password `TM88888`; the same password is used for `sudo`), and internet access from the printer.
- Tested on: ZR Ultra S system image 1.1.21. On other firmware versions, do step 1 first and stop if it does not match.
- This is unofficial and not supported by WonderMaker. It changes a few things on the printer; everything is listed in the Undo section.

## How it works

1. A tiny root-owned script, `chamber-light`, writes `1` or `0` to the light's GPIO pin. It accepts only `on` or `off` and touches nothing else.
2. A `sudoers` rule lets the printer's normal user run only that script without a password.
3. Klipper's `gcode_shell_command` extension lets a macro run the script.
4. The macros are defined in their own file, `zr_app.cfg`, so `printer.cfg` only gets one added line.

## Before you start

Open a terminal (Windows: PowerShell) and log in:

```
ssh t13dp@<printer-ip-address>
```

When asked, enter the password `TM88888` (WonderMaker's documented default). If you have changed it, use your own. You will be asked for it again when a `sudo` command runs.

Every command below is typed or pasted on the printer over SSH, in the order shown. Paste one block at a time and check the result before continuing.

## Step 1: Confirm the light's pin

Make sure the printer is idle. With the light **off**, run:

```
cat /sys/class/gpio/gpio76/value
```

Turn the light **on** from the touchscreen and run the same command again.

You should see `0` with the light off and `1` with it on. If you do not, **stop here**: your firmware uses a different pin, and the rest of this guide would not switch your light.

## Step 2: Install the shell-command extension

Klipper cannot run commands on its own. This free, widely used add-on (from the KIAUH project) adds that ability.

```
cd ~ && git clone --depth 1 https://github.com/dw-0/kiauh.git
find ~/kiauh -name gcode_shell_command.py
```

The second command prints a path ending in `gcode_shell_command.py`. Optional but recommended: read the file (`cat <that path>`). It is short and only defines the `gcode_shell_command` config section and the `RUN_SHELL_COMMAND` command.

Install it (use the path that `find` printed if it differs from this one):

```
sudo systemctl stop klipper
cp ~/kiauh/kiauh/extensions/gcode_shell_cmd/assets/gcode_shell_command.py ~/klipper/klippy/extras/gcode_shell_command.py
sudo systemctl start klipper
systemctl is-active klipper
```

The last line must print `active`. Fluidd may later show a notice about an "untracked source file" in Klipper. That just means an add-on is installed; it is not an error.

## Step 3: Install the light helper

```
sudo tee /usr/local/bin/chamber-light >/dev/null <<'EOT'
#!/bin/sh
PIN=/sys/class/gpio/gpio76/value
case "$1" in
  on)  echo 1 > "$PIN" ;;
  off) echo 0 > "$PIN" ;;
  *)   echo "usage: chamber-light on|off" >&2; exit 2 ;;
esac
EOT
sudo chown root:root /usr/local/bin/chamber-light
sudo chmod 755 /usr/local/bin/chamber-light
```

Allow your user to run only that script without a password:

```
echo 't13dp ALL=(root) NOPASSWD: /usr/local/bin/chamber-light' | sudo tee /etc/sudoers.d/chamber-light
sudo chmod 440 /etc/sudoers.d/chamber-light
sudo visudo -cf /etc/sudoers.d/chamber-light
```

`visudo` must say `parsed OK`. If it reports an error, run `sudo rm /etc/sudoers.d/chamber-light` and start this step again.

Test it. The light should turn on for two seconds, then off:

```
sudo -n /usr/local/bin/chamber-light on; sleep 2; sudo -n /usr/local/bin/chamber-light off
```

Important: the script must stay owned by root and not writable by your user. If your user could edit it, the sudo rule would give that user full root access.

## Step 4: Add the Klipper macros

Back up your config, then create the new file:

```
cp ~/printer_data/config/printer.cfg ~/printer_data/config/printer.cfg.bak-before-app
cat > ~/printer_data/config/zr_app.cfg <<'EOT'
[gcode_shell_command chamber_light_on]
command: sudo -n /usr/local/bin/chamber-light on
timeout: 2.
verbose: False

[gcode_shell_command chamber_light_off]
command: sudo -n /usr/local/bin/chamber-light off
timeout: 2.
verbose: False

[gcode_macro CHAMBER_LIGHT_ON]
gcode:
    RUN_SHELL_COMMAND CMD=chamber_light_on

[gcode_macro CHAMBER_LIGHT_OFF]
gcode:
    RUN_SHELL_COMMAND CMD=chamber_light_off
EOT
```

In Fluidd, open the **Configuration** page, then `printer.cfg`. Add this line near the top. Do not touch the auto-generated `SAVE_CONFIG` block at the bottom of the file:

```
[include zr_app.cfg]
```

Choose **Save & Restart**. If Klipper reports a config error, delete that one line and restart again. That puts everything back as it was.

## Step 5: Test in Fluidd

Open Fluidd's console and run `CHAMBER_LIGHT_ON`, then `CHAMBER_LIGHT_OFF`. The light should follow, and the touchscreen's light icon should update too.

## Step 6: Use it in the app

1. Open the printer in the app and pull down to refresh.
2. The chamber light tile on the Dashboard and the light card on the Control screen now work.
3. If the app did not pick the light automatically: printer **Settings**, **Chamber light**, choose the `CHAMBER_LIGHT_ON / CHAMBER_LIGHT_OFF` pair.

The app cannot read the light's true state through a macro, so it remembers the last command it sent. If you also use the touchscreen, the app's button may show the opposite state until you tap it once.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| `Unknown command: CHAMBER_LIGHT_ON` | The include line is missing from `printer.cfg`, or Klipper was not restarted. |
| `Section 'gcode_shell_command ...' is not a valid config section` | Step 2 did not complete. Check that `~/klipper/klippy/extras/gcode_shell_command.py` exists and is not empty, then restart Klipper. |
| The macro runs but the light does not change | Repeat the test line in step 3. If that works, make sure the macro file has `sudo -n` and the exact script path. |
| `sudo: a password is required` in the test | The sudoers rule is not active. Re-run the `visudo -cf` check in step 3. |
| App does not list the light | Pull down to refresh the Dashboard. Then check Settings, Chamber light. |

## Undo

```
sudo rm /usr/local/bin/chamber-light
sudo rm /etc/sudoers.d/chamber-light
rm ~/printer_data/config/zr_app.cfg
rm ~/klipper/klippy/extras/gcode_shell_command.py
rm -rf ~/kiauh
```

Then remove the `[include zr_app.cfg]` line from `printer.cfg` (or restore `printer.cfg.bak-before-app`) and restart Klipper.

## After a firmware update

WonderMaker's update and reset scripts can replace `printer.cfg`. If the app's light stops working after an update, check whether the `[include zr_app.cfg]` line is still in `printer.cfg` and add it back if needed. The helper script and sudoers rule live outside the config folder and normally survive.

## Security note

The ZR Ultra S also runs an Android Debug Bridge service (`adbd`) as root and listens on TCP port 5555 on every network interface. That is WonderMaker's design, not part of this guide, but it means anyone on your local network may be able to get a root shell. Do not expose the printer directly to the internet. If you add remote access, use a VPN such as Tailscale.
