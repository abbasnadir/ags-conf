#!/bin/bash
# The login of the fake PC: sound, a keyring, a music player and some windows. Then the shell with the tests.
export XDG_SESSION_ID=c1
# So that the windows to choose a file are ones of the shell itself
export GDK_DEBUG=no-portals
# The real ones, for what the tests start themselves
for program in pipewire wireplumber pipewire-pulse; do $program >/tmp/$program.log 2>&1 & sleep 0.3; done
mkdir -p "$HOME/.local/share/keyrings"; printf login >"$HOME/.local/share/keyrings/default"
printf '\n' | gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1
for _ in $(seq 50); do pactl info >/dev/null 2>&1 && break; sleep 0.1; done
pactl load-module module-null-sink sink_name=speakers sink_properties=device.description=Speakers >/dev/null
pactl load-module module-null-sink sink_name=headphones sink_properties=device.description=Headphones >/dev/null
pactl load-module module-remap-source master=headphones.monitor source_name=microphone source_properties=device.description=Microphone >/dev/null
pactl set-default-source microphone
/venv/bin/python /src/tests/pc/player.py >/tmp/player.log 2>&1 &
/venv/bin/python /src/tests/pc/tray.py >/tmp/tray.log 2>&1 &
for name in editor browser; do gjs -m /src/tests/pc/window.js "$name" & done >/tmp/windows.log 2>&1
sleep 1.5
# Some areas have fewer programs.
PATH=${SHELL_PATH:-$PATH} /shell >/out/shell.log 2>&1
cp /tmp/*.log /out/ 2>/dev/null
echo done >/out/done
