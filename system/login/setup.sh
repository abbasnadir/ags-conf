#!/bin/sh
# Makes the lock screen of the shell the login screen too: setup.sh install | remove | status
# The code is copied to a folder that only root can change, because it sees the passwords of everybody.
set -e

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
    find login.tsx windows/lock shared styles system/login -type f | LC_ALL=C sort | xargs cat | sha256sum | cut -c1-16
}

# Value of a line in [default_session] of greetd's config
greetd_value() {
    sed -n "/^\[default_session\]/,/^\[[a-z]/s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*\"\(.*\)\"[[:space:]]*\$/\1/p" "$config" | head -1 | sed 's/\\"/"/g'
}

in_use() {
    [ -r "$config" ] && [ "$(greetd_value command)" = "$dir/start.sh" ]
}

status() {
    if in_use; then
        [ "$(cat "$dir/version" 2>/dev/null)" = "$(version)" ] && echo on || echo old
    elif command -v greetd >/dev/null; then
        echo off
    else
        echo missing
    fi
}

install_login() {
    for program in greetd Hyprland hyprctl gjs ags sudo; do
        command -v "$program" >/dev/null || fail "Not installed: $program"
    done
    [ -f "$config" ] || fail "$config is missing, greetd comes with one."
    files=$(mktemp -d)
    trap 'rm -rf "$files"' EXIT
    ags bundle "$shell/login.tsx" "$files/login" --root "$shell" --gtk 4
    cp "$shell/system/login/start.sh" "$shell/system/login/hyprland.lua" "$self" "$files/"
    version >"$files/version"
    echo "The login screen goes to $dir, and greetd will start it. Your old login stays as a fallback."
    sudo sh "$self" copy "$files" "$(id -un)"
    # The running shell copies its look for it.
    ags request login-look >/dev/null 2>&1 || true
    echo "Done. You see it the next time you log out or start the PC."
}

# As root
copy() {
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
        [ "$(basename "${old:-none}")" = greetd.service ] || basename "${old:-none}" >"$dir/manager"
    fi
    install -m755 "$files/login" "$files/start.sh" "$files/setup.sh" "$dir/"
    install -m644 "$files/hyprland.lua" "$files/version" "$dir/"
    chown "$owner" "$state/look"
    chown "$greeter" "$state/home"
    chmod 755 "$state" "$state/look"
    chmod 700 "$state/home"

    # Last, when everything it needs is there
    awk -v line="command = \"$dir/start.sh\"" '
        /^\[/ { inside = ($0 ~ /^\[default_session\]/) }
        inside && /^[[:space:]]*command[[:space:]]*=/ { print line; next }
        { print }
    ' "$config" >"$config.new"
    chmod --reference="$config" "$config.new"
    mv "$config.new" "$config"
    in_use || {
        cp "$backup" "$config"
        fail "$config could not be changed, so nothing is different."
    }
    [ ! -f "$dir/manager" ] || systemctl enable --force greetd.service
}

# As root
delete() {
    [ ! -f "$backup" ] || mv "$backup" "$config"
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
        sudo sh "$self" delete
        echo "Done. Your old login is back."
        ;;
    copy) copy "$2" "$3" ;;
    delete) delete ;;
    *) fail "setup.sh install | remove | status" ;;
esac
