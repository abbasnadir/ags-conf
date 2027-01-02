# Two backlights, a hypridle that talks and stops, and commands that are left from deleted settings.
mkdir -p /sys/class/backlight/other_backlight "$HOME/.local/state/ags-shell"
echo 10 >/sys/class/backlight/other_backlight/brightness; echo 20 >/sys/class/backlight/other_backlight/max_brightness; echo raw >/sys/class/backlight/other_backlight/type
rm /tmp/programs/hypridle
printf '#!/bin/sh\necho "hypridle $*" >>/tmp/calls.log\necho hello; echo careful >&2\nsleep 2\n' >/tmp/programs/hypridle
chmod +x /tmp/programs/hypridle
echo '{ "commands": { "tool:terminal": { "run": "left over" }, "key:mine": { "run": "satty", "label": "Mine" } } }' >"$HOME/.local/state/ags-shell/commands.json"
# Lines of hyprland.lua that are in another file
echo 'hl.bind("SUPER + F7", hl.dsp.exec_cmd("first"))' >"$HOME/.config/hypr/more.lua"
