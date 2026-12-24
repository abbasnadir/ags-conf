# AGS shell (v2)

Material You Hyprland shell for AGS v3 / GTK4. Colors come from the wallpaper via matugen.

## Requirements

`aylurs-gtk-shell` 3, `libastal-*` (hyprland, battery, network, bluetooth, tray, mpris, notifd,
wireplumber, apps, powerprofiles, auth), `gtk4-layer-shell`, `gtk4-session-lock`, `webkitgtk-6.0`,
`matugen`, `awww`, `cliphist`, `wl-clipboard`, `libqalculate`, `brightnessctl`, `grim`, `slurp`,
`satty` (optional), `hyprsunset`, `envycontrol` (optional), Material Symbols Rounded + Google Sans Flex
fonts (falls back to Adwaita Sans / Roboto).

## Hyprland

`~/.config/hypr/ags/shell.lua` holds the keybinds, layer rules and autostart. Load it at the end of
`hyprland.lua`:

```lua
pcall(require, "ags.colors") -- borders from the wallpaper palette
require("ags.shell")
```

| Keys | Action |
| --- | --- |
| Super+Tab | Overview |
| Super+R | App launcher: all apps, type to filter (`>` run, `=` calculator, `;` clipboard) |
| Super+N | Sidebar |
| Omen key | Sidebar: laptop controls |
| Super+L | Lock |
| Super+Escape | Session menu |
| Super+, | Customize: bar layout, workspaces, battery, theme |
| Super+W / Super+Shift+W | Wallpaper picker / random wallpaper |
| Copilot key (Super+Shift+F23, bound as `code:201`) | AI chat |
| Print / Shift+Print | Screenshot region / screen |

Everything is also reachable from scripts: `ags request help`.

Start the shell with `system/run.sh` instead of `ags run`: it logs to
`~/.local/state/ags-shell/ags.log`, restarts the shell after a crash and locks the screen again if it
was locked. `ags quit` stops it for good.

## Customizing

Open the Customize window with Super+, , a right-click on an empty part of the bar, or the sliders
button in the sidebar. Changes apply at once and are saved in `~/.config/ags-shell/settings.json`.

- **Layout**: which items go on the top and bottom bar, bar shape and height.
- **Workspaces**: preview, number or dot; extra workspaces go into a menu or a second row.
- **Battery**: green / yellow / red or theme colors, line under the icon, glow across the bar.
- **Theme**: ready-made themes, your own saved themes, single colors, roundness, opacity, font.

Model thoughts can be turned off in the AI chat's settings.

## Fan and performance controls (HP Victus)

The fan mode and platform profile live in sysfs and are root-only by default. Install the udev rule
once to give your user write access:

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
