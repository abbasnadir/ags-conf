# AGS shell (v2)

Material You Hyprland shell for AGS v3 / GTK4. Colors come from the wallpaper via matugen.

## Requirements

`aylurs-gtk-shell` 3, `libastal-*` (hyprland, battery, bluetooth, tray, mpris, notifd,
wireplumber, apps, powerprofiles, auth), `networkmanager` (with `libnm`), `power-profiles-daemon` or `tuned-ppd`, `gtk4-layer-shell`, `gtk4-session-lock`, `webkitgtk-6.0`,
`cliphist`, `wl-clipboard`, Material Symbols Rounded + Google Sans Flex fonts (falls back to
Adwaita Sans / Roboto). Hyprland 0.57 or newer with a Lua config.

One program for each of these jobs. The first one is the default, the others are used when it isn't
installed, and Customize > Programs can pick any of them or your own command:

| Job | Programs |
| --- | --- |
| Terminal | `kitty`, `foot`, `alacritty`, `ghostty`, `wezterm`, `konsole`, `gnome-terminal`, `xterm` |
| Wallpaper | `awww`, `swww`, `hyprpaper`, `swaybg` |
| Colors from the wallpaper | `matugen` (4 or newer is best), built-in |
| Screenshot | `grim` + `slurp`, `hyprshot`, `grimblast` |
| After a screenshot | `satty`, `swappy`, save and copy |
| Color picker | `hyprpicker`, `grim` + `slurp` |
| Night light | `hyprsunset`, `wlsunset`, `gammastep` |
| Brightness | `brightnessctl`, `light` |
| Calculator | `qalc` (libqalculate), `bc` |
| Locking and screen off when idle (optional) | `hypridle`, `swayidle` |
| Waves in the music player (optional) | `pw-record` (PipeWire), `parec` |
| GPU switching (optional) | `envycontrol`, `supergfxctl` |

`gtksourceview5` is optional and adds line numbers and colors to the CSS editor.

## Hyprland

`system/shell.lua` holds the media keys, layer rules and autostart, and loads the shortcuts. Link it:

```sh
mkdir -p ~/.config/hypr/ags
ln -s ~/.config/ags/system/shell.lua ~/.config/hypr/ags/shell.lua
ln -s ~/.config/ags/system/before.lua ~/.config/hypr/ags/before.lua
```

Make this the first line of `~/.config/hypr/hyprland.lua`. It is optional and lets Customize show and change
the shortcuts in that file:

```lua
pcall(require, "ags.before")
```

Then add this to the end of `~/.config/hypr/hyprland.lua`:

```lua
pcall(require, "ags.colors") -- borders from the wallpaper palette
require("ags.shell")
hl.on("hyprland.start", function() hl.exec_cmd(os.getenv("HOME") .. "/.config/ags/system/run.sh") end)
```

The shell writes the shortcuts to `~/.config/hypr/ags/binds.lua`. These are the defaults, and
Customize > Shortcuts changes them. Changed shortcuts of `hyprland.lua` go to `ags/changes.lua` next to it, so
that file itself is never edited:

| Keys | Action |
| --- | --- |
| Super+Tab | Overview |
| Super+R | App launcher: all apps, type to filter (`>` run, `=` calculator, `;` clipboard) |
| Super+N | Sidebar |
| Omen key | Sidebar: laptop controls |
| Super+L | Lock |
| Super+Escape | Session menu |
| Super+, | Customize |
| Super+S / Super+A | Magic workspaces (Customize > Workspaces) |
| Super+W / Super+Shift+W | Wallpaper picker / random wallpaper |
| Copilot key (Super+Shift+F23, bound as `code:201`) | AI chat |
| Print / Shift+Print | Screenshot region / screen |

Everything is also reachable from scripts: `ags request help`.

Start the shell with `system/run.sh` instead of `ags run`: it stops other notification daemons, logs to
`~/.local/state/ags-shell/ags.log`, restarts the shell after a crash and locks the screen again if it
was locked. `ags quit` stops it for good.

## Customizing

Open the Customize window with Super+, , a right-click on an empty part of the bar, or the sliders
button in the sidebar. Changes apply at once and are saved in `~/.config/ags-shell/settings.json`.

- **Theme**: ready-made themes with matching wallpapers, your own saved themes, dark or light, single
  colors, roundness, opacity, font.
- **Bar**: which items go on the top and bottom bar. Click an item for its own options: icon,
  color, background, clock format, which status icons show, middle and right click commands. Shape,
  height and opacity can be shared or different for each bar. Battery colors are here too.
- **Panels**: what the sidebar shows and in which order, the look of the music player, first day of the week,
  and a separate look for the AI chat.
- **Workspaces**: name, icon, color, look and shortcuts of each workspace. Add, remove and reorder
  magic workspaces.
- **Shortcuts**: click one and press the new keys. It warns when they are already used. Your own commands and
  the shortcuts of Hyprland are there too.
- **Power**: locking, screen off and sleep when nobody uses the PC, what sleep means, what the power button and
  the lid do, and the buttons of the power menu.
- **Programs**: which program does each job, and the web search of the launcher.
- **Custom CSS**: your own styles for any part of the shell, with a searchable list of every class. The
  same list is in [docs/css.md](docs/css.md).
- **This PC**: what the performance card shows, what Gaming and Battery mode change
  (fans, power profile, refresh rate, effects), fan control file for other laptops. Options this
  PC doesn't support are hidden.

Model thoughts can be turned off in the AI chat's settings.

## Power profiles, fans and other hardware

Power profiles go through the standard `org.freedesktop.UPower.PowerProfiles` service, so they work on
every PC where `power-profiles-daemon` (Arch, Ubuntu, Debian) or `tuned-ppd` (Fedora) runs:

```sh
sudo systemctl enable --now power-profiles-daemon
```

Without it the buttons are hidden. If the shell says that the system refused to switch, check
`powerprofilesctl` and `journalctl -u power-profiles-daemon`. Older versions of this shell came with a
udev rule that caused exactly that, installing the one below replaces it.

Sensors, GPUs, screens and the backlight are detected, and anything missing is hidden.

Linux has no standard service for fans, so the fan buttons are an optional extra. They only show up when
the shell may write the fan mode of the laptop's driver. That is known to work on an HP Victus, and this
rule allows it for the `wheel` group:

```sh
sudo install -m644 ~/.config/ags/system/90-ags-hp-controls.rules /etc/udev/rules.d/
sudo udevadm control --reload
sudo udevadm trigger --action=add -s hwmon
```

On systems without a `wheel` group (Debian, Ubuntu), put your own group in the rule before the last two commands:
`sudo sed -i "s/root:wheel/root:$(id -gn)/" /etc/udev/rules.d/90-ags-hp-controls.rules`

ThinkPad and ASUS drivers are looked for too, but they need their own rule and are untested. Starting the
shell never changes the fans.

To try changes without touching fans, power profile, refresh rate, brightness or GPU mode, start it
with `AGS_SHELL_SAFE=1 system/run.sh`.

## Web tab on Ubuntu

Ubuntu 23.10 and newer don't let programs make their own sandbox, which WebKit needs for web pages. If the Web tab
says so, allow it for `bwrap` with a file `/etc/apparmor.d/bwrap`:

```
abi <abi/4.0>,
include <tunables/global>
profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
}
```

Then run `sudo systemctl reload apparmor`.

## Lock screen password

The password is checked by PAM with the rules in `/etc/pam.d/astal-auth`, which come with Astal's auth library. If
they are missing, those of `hyprlock`, `swaylock`, `gtklock` or `login` are used. Without any of them the shell
refuses to lock, because no password would be accepted. On NixOS add `security.pam.services.astal-auth = {};`.

## If the lock screen crashes

`system/run.sh` restarts the shell and locks again by itself. If Hyprland still shows a red
"lockscreen died" screen, switch to a TTY (Ctrl+Alt+F3), log in, then:

```sh
export WAYLAND_DISPLAY=wayland-1 HYPRLAND_INSTANCE_SIGNATURE=$(ls /run/user/1000/hypr | head -1)
hyprctl eval 'hl.config({ misc = { allow_session_lock_restore = true } })'
ags quit; ags run --log-file /tmp/ags.log &
sleep 2; ags request lock
```

Switch back with Ctrl+Alt+F1 and unlock normally.

## Going back to the old shell

```sh
ags quit; git -C ~/.config/ags checkout main; ags run
```
