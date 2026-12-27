#!/bin/sh
# Runs the login screen in a Hyprland of its own. greetd starts this. When the login screen doesn't show up or
# crashes, the login that was used before takes over, so there is always a way in.

export AGS_LOGIN_DIR="${AGS_LOGIN_DIR:-/usr/local/share/ags-login}"
state="${AGS_LOGIN_STATE:-/var/lib/ags-login}"

old_login() {
    echo "falling back to the old login" >&2
    exec sh -c "$(cat "$AGS_LOGIN_DIR/before")"
}

[ -w "$state/home" ] && [ -w "$XDG_RUNTIME_DIR" ] || old_login
AGS_LOGIN_RUN="$XDG_RUNTIME_DIR/ags-login"
rm -rf "$AGS_LOGIN_RUN"
mkdir -p "$AGS_LOGIN_RUN" "$state/home/.cache/ags-shell"
cp "$state/look/palette.json" "$state/home/.cache/ags-shell/" 2>/dev/null

(
    export AGS_LOGIN_RUN HOME="$state/home" XDG_CONFIG_HOME="$state/look" XDG_DATA_HOME="$state/look"
    export XDG_CACHE_HOME="$state/home/.cache" XDG_STATE_HOME="$state/home/.local/state"
    export GDK_WAYLAND_DISABLE=ext_background_effect_manager_v1

    # Only names and paths of the system are taken over from the user.
    while IFS='=' read -r name value; do
        case "$value" in *..* | *[!A-Za-z0-9/._:-]*) continue ;; esac
        case "$name=$value" in
            AQ_DRM_DEVICES=/dev/dri/* | __EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/* | VK_ICD_FILENAMES=/usr/share/* | GSK_RENDERER=*)
                export "$name=$value"
                ;;
        esac
    done 2>/dev/null <"$state/look/env"

    bus=
    [ -n "$DBUS_SESSION_BUS_ADDRESS" ] || [ -S "$XDG_RUNTIME_DIR/bus" ] || bus=dbus-run-session
    exec $bus Hyprland -c "$AGS_LOGIN_DIR/hyprland.lua"
) >"$state/home/login.log" 2>&1 &
hyprland=$!

waited=0
while [ ! -e "$AGS_LOGIN_RUN/shown" ] && kill -0 "$hyprland" 2>/dev/null; do
    if [ "$waited" -ge 20 ]; then
        # Hyprland is a child when dbus-run-session started it.
        all="$hyprland $(pgrep -P "$hyprland")"
        kill $all 2>/dev/null
        sleep 3
        kill -9 $all 2>/dev/null
        break
    fi
    sleep 1
    waited=$((waited + 1))
done
wait "$hyprland"

[ -e "$AGS_LOGIN_RUN/done" ] && exit 0
old_login
