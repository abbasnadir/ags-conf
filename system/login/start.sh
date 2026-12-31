#!/bin/sh
# Runs the login screen in a Hyprland of its own. greetd starts this. When the login screen doesn't show up or
# crashes, the login that was used before takes over, so there is always a way in.

export AGS_LOGIN_DIR="${AGS_LOGIN_DIR:-/usr/local/share/ags-login}"
state="${AGS_LOGIN_STATE:-/var/lib/ags-login}"

old_login() {
    echo "falling back to the old login" >&2
    before=$(cat "$AGS_LOGIN_DIR/before")
    PATH="$PATH:/usr/sbin:/sbin"
    # It may have been uninstalled since then. This one comes with greetd.
    command -v "${before%% *}" >/dev/null || before="agreety --cmd /bin/sh"
    exec sh -c "$before"
}

[ -w "$state/home" ] && [ -w "$XDG_RUNTIME_DIR" ] || old_login
AGS_LOGIN_RUN="$XDG_RUNTIME_DIR/ags-login"
rm -rf "$AGS_LOGIN_RUN"
mkdir -p "$AGS_LOGIN_RUN"

# A user can put anything in the folder with the look, and graphics drivers and GTK load programs from the folders for
# settings and data. So those are others, which get only the files that the login screen needs.
settings="$state/home/.config"
data="$state/home/.local/share"
rm -rf "$settings" "$data" "$state/home/.cache/ags-shell"
mkdir -p "$settings/ags-shell" "$data" "$state/home/.cache/ags-shell"
ln -s "$state/look/faces" "$settings/faces"
ln -s "$state/look/fonts" "$data/fonts"

# Reading a pipe would never end.
take() {
    [ ! -f "$state/look/$1" ] || timeout 5 cp "$state/look/$1" "$2"
}
take palette.json "$state/home/.cache/ags-shell/palette.json"
take ags-shell/settings.json "$settings/ags-shell/settings.json"
take hyprland "$settings/hyprland"
take next.json "$settings/next.json"
take env "$AGS_LOGIN_RUN/env"

# Whether every path of a list with : between them is in a folder
all_in() {
    rest="$2:"
    while [ -n "$rest" ]; do
        case "$rest" in "$1"*) rest="${rest#*:}" ;; *) return 1 ;; esac
    done
}

(
    export AGS_LOGIN_RUN HOME="$state/home" XDG_CONFIG_HOME="$settings" XDG_DATA_HOME="$data"
    export XDG_CACHE_HOME="$state/home/.cache" XDG_STATE_HOME="$state/home/.local/state"
    export GDK_WAYLAND_DISABLE=ext_background_effect_manager_v1
    # Where install.sh puts Astal when there is no package of it
    [ ! -d /usr/local/lib/girepository-1.0 ] || export GI_TYPELIB_PATH=/usr/local/lib/girepository-1.0

    # Only names and paths of the system are taken over from the user.
    while IFS='=' read -r name value; do
        case "$value" in *..* | *[!A-Za-z0-9/._:-]*) continue ;; esac
        case "$name" in
            AQ_DRM_DEVICES) all_in /dev/dri/ "$value" || continue ;;
            __EGL_VENDOR_LIBRARY_FILENAMES | VK_ICD_FILENAMES) all_in /usr/share/ "$value" || continue ;;
            GSK_RENDERER) ;;
            *) continue ;;
        esac
        export "$name=$value"
    done 2>/dev/null <"$AGS_LOGIN_RUN/env"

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
