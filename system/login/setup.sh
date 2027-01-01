#!/bin/sh
# Makes a login screen that looks like the lock screen: setup.sh install | remove | status
# The code is copied to a folder that only root can change, because it sees the passwords of everybody.
set -e
# Debian has greetd in there, but only root looks for programs there.
PATH="$PATH:/usr/local/sbin:/usr/sbin:/sbin"

dir=/usr/local/share/ags-login
state=/var/lib/ags-login
config=/etc/greetd/config.toml
backup=/etc/greetd/config.toml.before-ags-login
manager=/etc/systemd/system/display-manager.service

self=$(readlink -f "$0")
shell=$(dirname "$(dirname "$(dirname "$self")")")

fail() {
    echo "$*" >&2
    exit 1
}

version() {
    cd "$shell"
    find login.tsx windows/lock/login windows/lock/user.ts windows/lock/desktops.ts windows/lock/parts.tsx shared styles system/login -type f | LC_ALL=C sort | xargs cat | sha256sum | cut -c1-16
}

# Value of a line in [default_session] of greetd's config
greetd_value() {
    sed -n "/^\[default_session\]/,/^\[[a-z]/s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*[\"']\(.*\)[\"'][[:space:]]*\(#.*\)\{0,1\}\$/\1/p" "$config" | head -1 | sed 's/\\"/"/g'
}

in_use() {
    [ -r "$config" ] && [ "$(greetd_value command)" = "$dir/start.sh" ]
}

has_systemd() {
    [ -d /run/systemd/system ]
}

# greetd reads its config only when it starts, and can't show a login screen anymore after its program was replaced.
needs_restart() {
    if ! pid=$(pgrep -o -x greetd); then
        ! has_systemd || ! systemctl -q is-active greetd.service
        return
    fi
    ticks=$(cut -d ' ' -f 22 "/proc/$pid/stat" 2>/dev/null) || return 1
    started=$(awk -v now="$(date +%s)" -v ticks="$ticks" -v hz="$(getconf CLK_TCK)" '{ printf "%d", now - $1 + ticks / hz }' /proc/uptime)
    for file in "$config" "$(command -v greetd)"; do
        [ "$(stat -L -c %Z "$file")" -le "$started" ] || return 0
    done
    return 1
}

status() {
    if in_use; then
        if [ "$(cat "$dir/version" 2>/dev/null)" != "$(version)" ]; then
            echo old
        elif needs_restart; then
            echo restart
        else
            echo on
        fi
    elif command -v greetd >/dev/null; then
        echo off
    else
        echo missing
    fi
}

as_root() {
    for program in sudo doas run0 pkexec; do
        if command -v "$program" >/dev/null; then
            "$program" "$@"
            return
        fi
    done
    fail "Needs sudo, doas, run0 or pkexec to change files of the system."
}

install_login() {
    for program in greetd Hyprland hyprctl gjs ags; do
        command -v "$program" >/dev/null || fail "Not installed: $program"
    done
    gjs -c 'imports.gi.versions.Gtk = "4.0"; imports.gi.Gtk4SessionLock' >/dev/null 2>&1 || fail "Not installed: gtk4-session-lock"
    case "$(readlink -f "$config")" in
        /nix/store/*) fail "NixOS makes $config itself, so it can't be changed from here." ;;
    esac
    [ -f "$config" ] || fail "$config is missing, greetd comes with one."
    files=$(mktemp -d)
    trap 'rm -rf "$files"' EXIT
    ags bundle "$shell/login.tsx" "$files/login" --root "$shell" --gtk 4
    cp "$shell/system/login/start.sh" "$shell/system/login/hyprland.lua" "$self" "$files/"
    version >"$files/version"
    echo "The login screen goes to $dir, and greetd will start it. Your old login stays as a fallback."
    as_root sh "$self" copy "$files" "$(id -un)"
    # The running shell copies its look for it.
    ags request login-look >/dev/null 2>&1 || true
    if needs_restart; then
        echo "Done. Restart your PC to finish, logging out is not enough this time."
    else
        echo "Done. You see it the next time you log out or start the PC."
    fi
    if has_systemd; then
        [ "$(systemctl get-default)" = graphical.target ] ||
            echo "Your PC starts without a login screen. To change that: systemctl set-default graphical.target"
    else
        echo "Make sure that greetd is started with your PC, and no other login manager."
    fi
}

# The line in [default_session] of a config that says what greetd starts
command_line() {
    awk '
        /^\[/ { inside = ($0 ~ /^\[default_session\]/) }
        inside && /^[[:space:]]*command[[:space:]]*=/ { print; exit }
    ' "$1"
}

# Puts another line there. In one step, because without a whole config nobody could log in.
set_command_line() {
    file=$(readlink -f "$config")
    # Keeps the owner and permissions
    cp -p "$file" "$file.new"
    line=$1 awk '
        /^\[/ { inside = ($0 ~ /^\[default_session\]/) }
        inside && /^[[:space:]]*command[[:space:]]*=/ { print ENVIRON["line"]; next }
        { print }
    ' "$file" >"$file.new" && mv "$file.new" "$file"
}

# Only that line, because the rest can have changed since then.
put_back() {
    old=
    [ ! -f "$backup" ] || old=$(command_line "$backup")
    [ -n "$old" ] || old="command = \"$(sed 's/"/\\"/g' "$dir/before")\""
    set_command_line "$old"
}

undo() {
    ! in_use || put_back
    rm -f "$dir/manager"
    fail "$1, so your login stays as it was."
}

# As root
copy() {
    # Also when yours is stricter, because the login screen runs as another user
    umask 022
    files=$1
    owner=$2
    greeter=$(greetd_value user)
    id "$greeter" >/dev/null 2>&1 || fail "greetd's user \"$greeter\" doesn't exist, see $config"

    mkdir -p "$dir" "$state/look" "$state/home"
    if ! in_use; then
        greetd_value command >"$dir/before"
        [ -s "$dir/before" ] || echo "agreety --cmd /bin/sh" >"$dir/before"
        cp "$config" "$backup"
        old=$(readlink "$manager" 2>/dev/null || true)
        ! has_systemd || [ "$(basename "${old:-none}")" = greetd.service ] || basename "${old:-none}" >"$dir/manager"
    fi
    install -m755 "$files/login" "$files/start.sh" "$files/setup.sh" "$dir/"
    install -m644 "$files/hyprland.lua" "$files/version" "$dir/"
    chown "$owner" "$state/look"
    chown "$greeter" "$state/home"
    chmod 755 "$dir" "$state" "$state/look"
    [ ! -f "$dir/before" ] || chmod 644 "$dir/before"
    chmod 700 "$state/home"

    # Last, when everything it needs is there. An unchanged file means that greetd doesn't have to start again.
    if in_use; then return; fi
    set_command_line "command = \"$dir/start.sh\"" || undo "$config could not be written"
    in_use || undo "$config could not be changed"
    [ ! -f "$dir/manager" ] || systemctl enable --force greetd.service || undo "greetd could not be turned on"
}

# As root
delete() {
    put_back
    rm -f "$backup"
    if [ -f "$dir/manager" ]; then
        old=$(cat "$dir/manager")
        systemctl disable greetd.service
        [ "$old" = none ] || systemctl enable --force "$old"
    fi
    rm -rf "$dir" "$state"
}

case "$1" in
    status) status ;;
    install) install_login ;;
    remove)
        in_use || fail "The login screen is not in use."
        as_root sh "$self" delete
        ags request login-look >/dev/null 2>&1 || true
        echo "Done. Your old login is back after you restart your PC."
        ;;
    copy) copy "$2" "$3" ;;
    delete) delete ;;
    *) fail "setup.sh install | remove | status" ;;
esac
