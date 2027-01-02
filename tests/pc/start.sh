#!/bin/bash
# Runs inside of the fake PC: starts its services and Hyprland, then the program with the tests.
mkdir -p /tmp/programs /run/dbus "$XDG_RUNTIME_DIR" "$HOME"/{Pictures/Wallpaper,.config/hypr,.local/share,.cache,.local/state}
chmod 700 "$XDG_RUNTIME_DIR"
for name in systemctl loginctl pkexec hyprshutdown uwsm envycontrol supergfxctl xdg-open firefox slurp grim satty swappy hyprpicker \
    hyprsunset hypridle hyprlock awww awww-daemon kitty foot qalc brightnessctl setfont pkill killall coolercontrol cliphist wl-copy wl-paste nautilus thunar sudo nmcli hyprshot nvidia-smi; do
    ln -sf /src/tests/pc/programs/stub "/tmp/programs/$name"
done
export PATH=/tmp/programs:$PATH
cat >/tmp/bus.conf <<C
<busconfig><type>system</type><listen>unix:path=/run/dbus/system_bus_socket</listen>
<policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy></busconfig>
C
dbus-daemon --config-file=/tmp/bus.conf --fork
# What is different on the PC of this area
[ ! -e "/src/tests/pc/areas/$TEST_AREA.sh" ] || . "/src/tests/pc/areas/$TEST_AREA.sh"
/venv/bin/python /src/tests/pc/devices.py >/tmp/devices.log 2>&1 &
/venv/bin/python /src/tests/pc/web.py >/tmp/web.log 2>&1 &
cp /src/assets/themes/{forest,midnight}/pictures/{forest,midnight}.jpg "$HOME/Pictures/Wallpaper/" 2>/dev/null
mkdir -p "$HOME/.config/hypr/ags"
ln -s /src/system/hyprland/{before,shell}.lua "$HOME/.config/hypr/ags/"
cp /src/tests/pc/hypr/hyprland.lua "$HOME/.config/hypr/"
WAYLAND_DISPLAY=/run/parent/wayland Hyprland --config "$HOME/.config/hypr/hyprland.lua" >/tmp/hyprland.log 2>&1 &
for _ in $(seq 100); do [ -S "$XDG_RUNTIME_DIR/wayland-1" ] && break; sleep 0.1; done
export HYPRLAND_INSTANCE_SIGNATURE=$(ls "$XDG_RUNTIME_DIR/hypr" | head -1) WAYLAND_DISPLAY=wayland-1
sleep 1
hyprctl output create headless T >/dev/null; sleep 0.5; hyprctl output remove WAYLAND-1 >/dev/null
hyprctl dispatch "hl.dsp.focus({ workspace = 1 })" >/dev/null
for _ in $(seq 400); do [ -e /tmp/devices-ready ] && break; sleep 0.1; done
[ -e /tmp/devices-ready ] || { echo "the fake hardware didn't start"; cat /tmp/devices.log; echo done >/out/done; exit 1; }
exec dbus-run-session -- "$@"
