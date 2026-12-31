#!/bin/sh
# Runs the shell, logs to ~/.cache/ags-shell/ags.log and restarts it after a crash.
# `ags quit` exits cleanly and is not restarted. Gives up after 5 crashes within a minute.

# GTK turns off blur behind its windows unless it is told to leave that to Hyprland.
export GDK_WAYLAND_DISABLE=ext_background_effect_manager_v1

if [ -z "$HYPRLAND_INSTANCE_SIGNATURE" ]; then
    echo "This shell only runs inside Hyprland, because it gets windows, workspaces and shortcuts from it." >&2
    exit 1
fi

private="${XDG_STATE_HOME:-$HOME/.local/state}/ags-shell"
dir="${XDG_CACHE_HOME:-$HOME/.cache}/ags-shell"
log="$dir/ags.log"
mkdir -p "$dir" "$private"
# Only for you
chmod 700 "$dir" "$private"
[ -f "$log" ] && mv -f "$log" "$log.old"

# Another notification daemon that is running, or was started by a notification while the shell was
# down, would keep the shell from showing any.
pkill -x 'swaync|mako|dunst' 2>/dev/null

# Where install.sh puts Astal when there is no package of it. Not every distribution looks in there.
typelibs=/usr/local/lib/girepository-1.0
[ ! -d "$typelibs" ] || export GI_TYPELIB_PATH="$typelibs${GI_TYPELIB_PATH:+:$GI_TYPELIB_PATH}"

shell=$(dirname "$(dirname "$(readlink -f "$0")")")
crashes=0
window=$(date +%s)
while :; do
    started=$(date +%s)
    ags run -d "$shell" >>"$log" 2>&1
    code=$?
    [ "$code" -eq 0 ] && exit 0

    now=$(date +%s)
    # Trying again doesn't help when a library isn't installed. The shell also runs without WebKit.
    missing=$(sed -n "s/.*Typelib file for namespace '\([^']*\)'.*/\1/p" "$log" | grep -v WebKit | sort -u | paste -sd ' ' -)
    if [ -n "$missing" ] && [ $((now - started)) -lt 10 ]; then
        hyprctl notify 3 30000 0 "AGS shell can't start, not installed: $missing" >/dev/null
        exit 1
    fi

    [ $((now - window)) -gt 60 ] && crashes=0 && window=$now
    crashes=$((crashes + 1))
    echo "=== $(date '+%F %T') shell exited with code $code (crash $crashes) ===" >>"$log"
    if [ "$crashes" -ge 5 ]; then
        hyprctl notify 3 15000 0 "AGS shell keeps crashing, see $log" >/dev/null
        exit 1
    fi
    sleep 1
    # The shell turns custom CSS off after too many of these. Without Hyprland you only logged out.
    hyprctl version >/dev/null 2>&1 && echo "$now" >>"$dir/crashes"
done
