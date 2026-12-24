# AGS shell (v2)

Material You Hyprland shell for AGS v3 / GTK4. Colors come from the wallpaper via matugen.

## Requirements

`aylurs-gtk-shell` 3, `libastal-*` (hyprland, battery, network, bluetooth, tray, mpris, notifd,
wireplumber, apps, powerprofiles, auth), `gtk4-layer-shell`, `gtk4-session-lock`, `webkitgtk-6.0`,
`cliphist`, `wl-clipboard`, Material Symbols Rounded + Google Sans Flex fonts (falls back to
Adwaita Sans / Roboto). Hyprland 0.57 or newer with a Lua config.

One program for each of these jobs. The first one is the default, the others are used when it isn't
installed, and Customize > Programs can pick any of them or your own command:

| Job | Programs |
| --- | --- |
| Terminal | `kitty`, `foot`, `alacritty`, `ghostty`, `wezterm`, `konsole`, `gnome-terminal`, `xterm` |
| Wallpaper | `awww`, `swww`, `hyprpaper`, `swaybg` |
| Colors from the wallpaper | `matugen`, built-in |
| Screenshot | `grim` + `slurp`, `hyprshot`, `grimblast` |
| After a screenshot | `satty`, `swappy`, save and copy |
| Color picker | `hyprpicker`, `grim` + ImageMagick |
| Night light | `hyprsunset`, `wlsunset`, `gammastep` |
| Brightness | `brightnessctl`, `light` |
| Calculator | `qalc` (libqalculate), `bc` |
| GPU switching (optional) | `envycontrol`, `supergfxctl` |

## Hyprland

`system/shell.lua` holds the media keys, layer rules and autostart, and loads the shortcuts. Link it:

```sh
mkdir -p ~/.config/hypr/ags
ln -s ~/.config/ags/system/shell.lua ~/.config/hypr/ags/shell.lua
```

Then add this to the end of `~/.config/hypr/hyprland.lua`:

```lua
pcall(require, "ags.colors") -- borders from the wallpaper palette
require("ags.shell")
hl.on("hyprland.start", function() hl.exec_cmd(os.getenv("HOME") .. "/.config/ags/system/run.sh") end)
```

The shell writes the shortcuts to `~/.config/hypr/ags/binds.lua`. These are the defaults, and
Customize > Shortcuts changes them:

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
- **Workspaces**: name, icon, color, look and shortcuts of each workspace. Add, remove and reorder
  magic workspaces.
- **Shortcuts**: click one and press the new keys. It warns when they are already used.
- **Programs**: which program does each job, and the web search of the launcher.
- **This PC**: what the performance card shows, what Gaming and Battery mode change
  (fans, power profile, refresh rate, effects), fan control file for other laptops. Options this
  PC doesn't support are hidden.

Model thoughts can be turned off in the AI chat's settings.

## Fan and performance controls

Fans, sensors, GPUs, screens and the backlight are detected, and anything missing is hidden. Fan
control is known to work on an HP Victus. ThinkPad and ASUS drivers are looked for too, but untested.
Starting the shell never changes the fans.

To try changes without touching fans, power profile, refresh rate, brightness or GPU mode, start it
with `AGS_SHELL_SAFE=1 system/run.sh`.

The fan mode and platform profile live in sysfs and are root-only by default. Install the udev rule
once to give the `wheel` group write access:

```sh
sudo install -m644 ~/.config/ags/system/90-ags-hp-controls.rules /etc/udev/rules.d/
sudo udevadm control --reload
sudo udevadm trigger --action=add -s hwmon -s platform-profile
```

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
