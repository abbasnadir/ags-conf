#!/bin/sh
# Installs everything the shell needs on any distribution, and asks before it changes something.
#   install.sh          shows what is missing, and asks
#   install.sh --yes    takes the recommended answer to every question
#   install.sh --check  only shows what is missing
# Running it again only does what is left. The parts are in system/install/.

shell=$(dirname "$(readlink -f "$0")")
. "$shell/system/install/packages.sh"
. "$shell/system/install/build.sh"
. "$shell/system/install/hyprland.sh"

# Everybody has to be able to use what goes into the system, also when your own files are private.
umask 022
needed_hyprland=0.57
answers=/dev/tty
mode=ask
case "${1:-}" in
    '') ;;
    --yes) mode=yes answers=/dev/null ;;
    --check) mode=check answers=/dev/null ;;
    *) sed -n '2,6s/^# //p' "$0" && exit 1 ;;
esac

# ---------------------------------------------------------------- talking

if [ -t 1 ]; then bold=$(printf '\033[1m') normal=$(printf '\033[0m'); else bold='' normal=''; fi

# Each argument is a line
say() { printf '%s\n' "$@"; }
title() { printf '\n%s\n' "$bold$*$normal"; }
problem() { problems="$problems
- $*"; }

fail() {
    say "$*" >&2
    exit 1
}

# ask <question> <y or n, the recommended answer>
ask() {
    [ "$mode" = ask ] || { [ "$2" = y ] && return 0 || return 1; }
    while :; do
        [ "$2" = y ] && printf '%s [Y/n] ' "$1" || printf '%s [y/N] ' "$1"
        read -r answer <"$answers" || exit 1
        case "${answer:-$2}" in [Yy]*) return 0 ;; [Nn]*) return 1 ;; esac
    done
}

as_root() {
    if [ "$(id -u)" = 0 ]; then
        "$@"
        return
    fi
    for program in sudo doas run0 pkexec; do
        if command -v "$program" >/dev/null; then
            "$program" "$@"
            return
        fi
    done
    fail "Needs sudo, doas, run0 or pkexec to install programs."
}

# ---------------------------------------------------------------- its folder

# Hyprland starts the shell from where it is, so it shouldn't stay in a folder for downloads.
settle_in() {
    place=${XDG_CONFIG_HOME:-$HOME/.config}/ags
    [ "$shell" != "$(readlink -f "$place")" ] || return 0
    ! starts_from_here || return 0
    if [ -e "$place" ] || [ -L "$place" ]; then
        say "" "There is something else in $place, so the shell stays in $shell. Don't move or delete that folder later."
        return
    fi
    say "" "The shell is in $shell. Hyprland starts it from there, so the folder has to stay."
    ask "Move it to $place?" y || return 0
    mkdir -p "${place%/*}" && mv "$shell" "$place" || fail "It could not be moved."
    say "Moved. The installer goes on from there."
    rmdir "$work"
    cd "$place" && exec ./install.sh "$@"
}

# ---------------------------------------------------------------- what is there

is_file() {
    for file in "$@"; do [ ! -e "$file" ] || return 0; done
    return 1
}

typelib() {
    is_file "$prefix/lib/girepository-1.0/$1.typelib" /usr/lib*/girepository-1.0/"$1.typelib" /usr/lib/*/girepository-1.0/"$1.typelib" && return
    # NixOS has them only in the environment of AGS.
    [ "$pm" = nix ] && command -v ags >/dev/null && grep -aq girepository "$(readlink -f "$(command -v ags)")"
}

at_least() {
    [ "$(printf '%s\n' "$1" "$2" | sort -V | head -1)" = "$1" ]
}

hyprland_version() {
    Hyprland --version-json 2>/dev/null | sed -n 's/.*"version": *"v\{0,1\}\([0-9.]*\).*/\1/p' | head -1
}

# Whether this PC has a thing of the table in packages.sh, or a program with that name
have() {
    case "$1" in
        hyprland) at_least "$needed_hyprland" "$(hyprland_version)" ;;
        portal) is_file /usr/libexec/xdg-desktop-portal-hyprland /usr/lib/xdg-desktop-portal-hyprland /usr/lib/*/xdg-desktop-portal-hyprland ;;
        graphics) is_file /usr/lib*/dri/*.so /usr/lib/*/dri/*.so /usr/lib*/gbm/*.so /usr/lib/*/gbm/*.so /usr/lib*/libgallium* /usr/lib/*/libgallium* /run/opengl-driver ;;
        logind) command -v loginctl >/dev/null ;;
        tls) is_file /usr/lib*/gio/modules/libgio*tls.so /usr/lib/*/gio/modules/libgio*tls.so /usr/lib*/gio/modules/libgioopenssl.so || [ "$pm" = nix ] ;;
        upower) is_file /usr/share/dbus-1/system-services/org.freedesktop.UPower.service /run/current-system/sw/share/dbus-1/system-services/org.freedesktop.UPower.service ;;
        # Either works. Changing from one to the other is not up to this script.
        sound) command -v pipewire-pulse >/dev/null || command -v pulseaudio >/dev/null ;;
        icons) is_file /usr/share/icons/Adwaita /run/current-system/sw/share/icons/Adwaita ;;
        keyring) is_file /usr/share/dbus-1/services/org.freedesktop.secrets.service /run/current-system/sw/share/dbus-1/services/org.freedesktop.secrets.service || command -v gnome-keyring-daemon >/dev/null || command -v kwalletd6 >/dev/null || command -v keepassxc >/dev/null ;;
        power-profiles-daemon) is_file /usr/share/dbus-1/system-services/*PowerProfiles.service /run/current-system/sw/share/dbus-1/system-services/*PowerProfiles.service ;;
        greetd) command -v greetd >/dev/null || is_file /usr/sbin/greetd ;;
        ags) have_ags ;;
        icon-font) fc-list 2>/dev/null | grep -q 'Material Symbols Rounded' ;;
        text-font) fc-list 2>/dev/null | grep -q 'Google Sans Flex' ;;
        *-[0-9].0 | GtkSource-5 | Secret-1) typelib "$1" ;;
        *) command -v "$1" >/dev/null ;;
    esac
}

astal="Astal-4.0 AstalIO-0.1 AstalApps-0.1 AstalBattery-0.1 AstalBluetooth-0.1 AstalHyprland-0.1 AstalMpris-0.1 AstalNotifd-0.1
AstalPowerProfiles-0.1 AstalTray-0.1 AstalWp-0.1"

have_ags() {
    case "$(ags --version 2>/dev/null)" in *" 3."*) ;; *) return 1 ;; esac
    for name in $astal; do typelib "$name" || return 1; done
}

# ---------------------------------------------------------------- what to install

need() {
    for thing in "$@"; do
        have "$thing" && continue
        if available "$thing"; then wanted="$wanted $thing"; else unavailable="$unavailable $thing"; fi
    done
}

# job <what for> <programs, the recommended one first> [optional]: one of them, unless there is one already
job() {
    for option in $2; do
        if have "$option"; then
            plan="$plan
  $1|$option|installed"
            return
        fi
    done
    options=
    for option in $2; do ! available "$option" || options="$options $option"; done
    set -- "$1" "${3:-}" $options
    if [ $# = 2 ]; then
        plan="$plan
  $1|-|not packaged for your distribution"
        return
    fi
    picked=$3
    if [ "$choosing" = yes ]; then
        # shellcheck disable=SC2086
        pick "$1" "$2" $options
    fi
    plan="$plan
  $1|${picked:-none}|"
    [ -z "$picked" ] || wanted="$wanted $picked"
}

# Asks which one, and sets `picked`
pick() {
    label=$1 optional=$2
    shift 2
    say "" "$bold$label$normal"
    number=0
    for option in "$@"; do
        number=$((number + 1))
        say "  $number) $option"
    done
    [ -z "$optional" ] || say "  0) none"
    while :; do
        printf 'Number [1]: '
        read -r answer <"$answers" || exit 1
        case "${answer:-1}" in
            0) [ -z "$optional" ] || { picked= && return; } ;;
            *[!0-9]*) ;;
            *) [ "${answer:-1}" -gt $# ] || { eval "picked=\${${answer:-1}}" && return; } ;;
        esac
    done
}

decide() {
    wanted= unavailable= plan= builds=
    need hyprland portal graphics logind bash curl pgrep setsid fc-list xdg-open gjs Gtk-4.0 Gtk4LayerShell-1.0 \
        cairo-1.0 GdkPixbuf-2.0 Soup-3.0 Secret-1 NM-1.0 nmcli tls upower bluetoothctl pw-record wpctl sound wl-copy icons sass
    job "Terminal" "kitty foot alacritty ghostty wezterm konsole"
    job "Wallpaper" "awww swww hyprpaper swaybg"
    job "Lock screen" "hyprlock" optional
    job "Lock and sleep when idle" "hypridle swayidle" optional
    need grim slurp
    job "Edit screenshots" "satty swappy" optional
    job "Pick colors from the screen" "hyprpicker" optional
    job "Night light" "hyprsunset wlsunset gammastep" optional
    job "Clipboard history" "cliphist" optional
    job "Calculator" "qalc bc" optional
    ! is_file /sys/class/backlight/* || job "Screen brightness" "brightnessctl" optional
    # TLP does the same, and some distributions can't have both.
    command -v tlp >/dev/null || job "Power profiles" "power-profiles-daemon tuned-ppd" optional
    job "Web tab of the AI chat" "WebKit-6.0" optional
    job "Save API keys of the AI chat" "keyring" optional
    job "Colors in the CSS editor" "GtkSource-5" optional

    have ags || builds="$builds ags"
    # These have a download of their own when the distribution has no package.
    have matugen || {
        if available matugen; then wanted="$wanted matugen"; elif matugen_runs; then builds="$builds matugen"; fi
    }
    case " $unavailable " in *" sass "*) ! sass_system >/dev/null || builds="$builds sass" ;; esac
    unavailable=$(printf ' %s ' "$unavailable" | sed 's/ sass / /')
    for font in icon-font text-font; do have "$font" || builds="$builds $font"; done
}

has() { case " $1 " in *" $2 "*) return 0 ;; esac && return 1; }

aur_helper() {
    [ "$pm" = pacman ] || return 1
    for program in paru yay; do ! command -v "$program" >/dev/null || { echo "$program" && return; }; done
    return 1
}

show_plan() {
    title "Programs"
    printf '%s\n' "$plan" | awk -F '|' 'NF { printf "%-32s %-24s %s\n", $1, $2, $3 }'
    packages=$(for thing in $wanted; do packages_of "$thing"; done | tr ' ' '\n' | sort -u | paste -sd ' ' -)
    if [ -n "$packages" ]; then
        title "Packages to install"
        say "$packages" | fold -s -w 100 | sed 's/^/  /'
    fi
    if [ -n "$builds" ]; then
        title "Not in your distribution, so it comes from the projects themselves"
        for build in $builds; do
            case "$build" in
                ags) if aur_helper >/dev/null; then say "  AGS 3 and Astal, from the AUR with $(aur_helper)"; else say "  AGS 3 and Astal, built here and put into $prefix. Takes some minutes and needs a compiler."; fi ;;
                sass) say "  Dart Sass, into $prefix" ;;
                matugen) say "  matugen, into $prefix" ;;
                icon-font) say "  Material Symbols Rounded, only for you" ;;
                text-font) say "  Google Sans Flex, only for you" ;;
            esac
        done
    fi
    ! updates_everything || { [ -z "$packages" ] && { ! has "$builds" ags || aur_helper >/dev/null; }; } || say "" "Your whole system is updated first, because $distro breaks when only a part is new."
}

# ---------------------------------------------------------------- doing it

install_wanted() {
    # shellcheck disable=SC2046,SC2086
    set -- $packages
    ! has "$builds" ags || aur_helper >/dev/null || set -- "$@" $(build_packages)
    [ $# -gt 0 ] || return 0
    title "Installing packages"
    ! updates_everything || update_everything || { problem "Your system could not be updated, so no packages were installed." && return 1; }
    install_packages "$@" && return
    say "" "That didn't work for all at once, so now one after the other."
    for name in "$@"; do install_packages "$name" >>"$log" 2>&1 || problem "Not installed: $name"; done
}

install_builds() {
    for build in $builds; do
        case "$build" in
            ags)
                title "AGS and Astal"
                if helper=$(aur_helper); then
                    # shellcheck disable=SC2046
                    "$helper" -S --needed $([ "$mode" = ask ] || echo --noconfirm) aylurs-gtk-shell libastal-4-git libastal-apps-git libastal-battery-git libastal-bluetooth-git \
                        libastal-hyprland-git libastal-mpris-git libastal-notifd-git libastal-powerprofiles-git libastal-tray-git \
                        libastal-wireplumber-git <"$answers"
                else
                    build_ags
                fi || problem "AGS could not be built. Why is at the end of $log"
                ;;
            sass) title "Dart Sass" && get_sass || problem "Dart Sass could not be downloaded." ;;
            matugen) title "matugen" && get_matugen || problem "matugen could not be downloaded. Colors from the wallpaper are simpler without it." ;;
            icon-font) title "Icons" && get_font "$icons_url" "$icons_sum" MaterialSymbolsRounded.ttf || problem "The font with the icons could not be downloaded." ;;
            text-font) title "Font" && get_font "$text_url" "$text_sum" GoogleSansFlex.ttf || problem "Google Sans Flex could not be downloaded, so another font is used." ;;
        esac
    done
}

# Other programs that manage the network. Names of processes end after 15 letters.
other_network() {
    for program in systemd-network iwd connmand dhcpcd wicked; do ! pgrep -x "$program" >/dev/null || printf ' %s' "$program"; done
}

set_up_services() {
    [ -d /run/systemd/system ] || for service in dbus elogind polkitd polkit; do turn_on "$service" >/dev/null 2>&1; done
    if ! pgrep -x NetworkManager >/dev/null; then
        others=$(other_network)
        if [ -z "$others" ]; then
            ask "Turn on NetworkManager, for the network in the sidebar?" y && turn_on NetworkManager networkmanager
        elif ask "Your network is managed by$others. Turn on NetworkManager too? Only say yes if you switch to it, or both get in each other's way." n; then
            turn_on NetworkManager networkmanager
        else
            problem "Without NetworkManager, the sidebar can't show or change your network."
        fi
    fi
    if ! pgrep -x bluetoothd >/dev/null && is_file /sys/class/bluetooth/*; then
        ask "Turn on Bluetooth?" y && turn_on bluetooth bluetoothd
    fi
    ! has "$wanted" power-profiles-daemon || turn_on power-profiles-daemon
    ! has "$wanted" tuned-ppd || turn_on tuned-ppd
}

fan_file() {
    for name in /sys/class/hwmon/*/name; do
        case "$(cat "$name" 2>/dev/null)" in hp | thinkpad | asus) is_file "${name%name}pwm1_enable" && return ;; esac
    done
    return 1
}

set_up_extras() {
    if fan_file && ! is_file /etc/udev/rules.d/90-ags-*.rules &&
        ask "Let administrators switch the fans of this laptop to full speed, from the sidebar?" n; then
        as_root install -m644 "$shell/system/udev/90-ags-fans.rules" /etc/udev/rules.d/ &&
            as_root udevadm control --reload && as_root udevadm trigger --action=add -s hwmon
    fi
    # Ubuntu doesn't let WebKit make its sandbox.
    if [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = 1 ] && have WebKit-6.0 && ! is_file /etc/apparmor.d/bwrap* &&
        ask "Allow the sandbox that the Web tab needs? Every program can use it then, which Ubuntu normally prevents. It adds /etc/apparmor.d/bwrap." y; then
        printf '%s\n' 'abi <abi/4.0>,' 'include <tunables/global>' 'profile bwrap /usr/bin/bwrap flags=(unconfined) {' '  userns,' '}' |
            as_root tee /etc/apparmor.d/bwrap >/dev/null && as_root systemctl reload apparmor
    fi
    login=$("$shell/system/login/setup.sh" status 2>/dev/null)
    if [ "$pm" != nix ] && { [ "$login" = off ] || { [ "$login" = missing ] && available greetd; }; } &&
        ask "Also log in with a screen that looks like the lock screen? It replaces your login manager, and can be turned off again." n; then
        # shellcheck disable=SC2046
        [ "$login" = off ] || install_packages $(packages_of greetd) $(packages_of Gtk4SessionLock-1.0)
        "$shell/system/login/setup.sh" install || problem "The login screen could not be installed. Your old one stays."
    fi
}

connect_hyprland() {
    if config_is_ready; then return; fi
    # Only the links are missing, for example after the folder of the shell was moved.
    if [ -e "$config" ] && [ -z "$(first_lines && last_lines)" ]; then
        link_files || problem "The links in $hypr/ags could not be made."
        ! starts_from_nowhere || problem "Hyprland starts the shell from a folder that is gone. Write $shell/system/run.sh in the line with system/run.sh in $config"
        return
    fi
    title "Hyprland"
    if [ ! -e "$config" ] && [ -e "$hypr/hyprland.conf" ]; then
        say "Your config is $hypr/hyprland.conf, but the shell needs the newer one in Lua. With a new hyprland.lua, Hyprland"
        say "no longer reads your old config, so your shortcuts and monitors have to be written again. The file stays."
        ask "Make a new hyprland.lua from the example of Hyprland?" n || {
            problem "The shell isn't connected to Hyprland, because your config is hyprland.conf. See \"Hyprland\" in README.md"
            return
        }
    else
        say "These lines go into $config, at the start and the end:"
        { first_lines && last_lines; } | sed "/^\$/d; s/^/  /"
        ask "Add them?" y || {
            problem "The shell isn't connected to Hyprland. See \"Hyprland\" in README.md"
            return
        }
    fi
    set_up_config || problem "The shell isn't connected to Hyprland yet, see above."
}

# Whether it really works, instead of only being installed
test_shell() {
    title "Checking"
    for thing in hyprland gjs ags sass Gtk-4.0 Gtk4LayerShell-1.0 Soup-3.0 Secret-1 NM-1.0 GdkPixbuf-2.0 cairo-1.0 icon-font wl-copy; do
        have "$thing" || problem "Still missing: $thing"
    done
    [ ! -e "$config" ] || [ -z "$(config_mistakes)" ] || problem "Hyprland finds a mistake in $config. \"Hyprland --verify-config\" says where."
    # Uses something of each part of Astal, with the folder that run.sh sets. On NixOS only AGS itself finds them.
    if [ "$pm" != nix ] && have ags; then
        GI_TYPELIB_PATH="$prefix/lib/girepository-1.0" gjs -c '
            const { gi } = imports
            gi.versions.Astal = "4.0"
            for (const type of [gi.Astal.Window, gi.AstalIO.Process, gi.AstalApps.Apps, gi.AstalBattery.Device, gi.AstalBluetooth.Bluetooth,
                gi.AstalHyprland.Hyprland, gi.AstalMpris.Mpris, gi.AstalNotifd.Notifd, gi.AstalPowerProfiles.PowerProfiles, gi.AstalTray.Tray,
                gi.AstalWp.Wp]) type.$gtype.name
        ' >"$work/test" 2>&1 && ! grep 'Failed to load' "$work/test" >/dev/null || {
            cat "$work/test" >>"$log"
            problem "Astal can't be loaded. Why is at the end of $log"
        }
    fi
    if have ags && ! ags bundle "$shell/app.tsx" "$work/shell" --root "$shell" --gtk 4 >>"$log" 2>&1; then
        problem "The shell can't be started. Why is at the end of $log"
    fi
}

# ---------------------------------------------------------------- start

[ "$(id -u)" != 0 ] || [ -n "${AGS_INSTALL_AS_ROOT:-}" ] || fail "Run this as the user who will use the shell, not as root. It asks for your password when it needs it."
case "$shell" in *[\'\"\\]*) fail "The folder of the shell can't have quotes or backslashes in its name: $shell" ;; esac
[ "$mode" != ask ] || (: <"$answers") 2>/dev/null || fail "Run this in a terminal, or with --yes."

find_package_manager
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' INT TERM
log="${XDG_CACHE_HOME:-$HOME/.cache}/ags-shell/install.log"
mkdir -p "${log%/*}" && : >"$log"
problems= packages= builds= choosing=no

title "AGS shell on ${distro:-this PC}"
[ "$mode" = check ] || settle_in "$@"
if [ "$pm" = nix ]; then
    if ! have hyprland || ! have ags; then
        say "NixOS installs programs from its own config, so this script can't. Copy $shell/system/install/nixos.nix"
        say "next to your configuration.nix, add ./nixos.nix to its \"imports\", rebuild, and run this again."
        exit 1
    fi
elif [ -z "$pm" ]; then
    say "This script doesn't know how to install packages here. It can only tell you what is missing, and do the rest."
else
    if [ "$mode" != check ]; then
        say "Reading what your distribution has ..."
        refresh_packages >>"$log" 2>&1 || problem "The list of packages could not be updated."
        get_awk >>"$log" 2>&1
    fi
    read_known
    if ! have hyprland; then
        offer=$(hyprland_offer)
        if ! at_least "$needed_hyprland" "${offer:-0}"; then
            say "The shell needs Hyprland $needed_hyprland or newer. Your distribution has ${offer:-none}."
            source=$(hyprland_source)
            [ -n "$source" ] || fail "Nobody that the Hyprland wiki names has a newer one for it either, so the shell can't run here yet. Install a newer
Hyprland yourself (https://wiki.hypr.land/getting-started/installation) and run this again."
            say "Its wiki names this source: $source"
            offer=$(source_offer)
            [ -z "$offer" ] || at_least "$needed_hyprland" "$offer" || fail "But that one has $offer, so the shell can't run here yet. Try again when it is updated, or install a
newer Hyprland from somewhere else before."
            say "It belongs to other people than your distribution, and whoever runs it can install programs on your PC."
            if [ "$mode" = check ]; then exit 1; fi
            ask "Add it?" y || fail "Then there is no Hyprland that the shell works with."
            add_hyprland_source || {
                remove_hyprland_source
                fail "It could not be added. Maybe it can't be reached right now, so try again later."
            }
            read_known
            offer=$(hyprland_offer)
            at_least "$needed_hyprland" "${offer:-0}" || {
                remove_hyprland_source
                fail "It has no Hyprland $needed_hyprland for $distro either, so it was removed again."
            }
        fi
    fi
fi

decide
show_plan
[ -z "$(echo $unavailable)" ] || {
    title "Missing, and not found in your repositories"
    say "  $(echo $unavailable)"
}
if [ "$mode" = check ]; then
    [ -n "$packages$builds$(echo $unavailable)" ] || say "" "Nothing is missing."
    exit 0
fi

if [ "$mode" = ask ] && [ -n "$packages$builds" ]; then
    while :; do
        printf '\nEnter = install, c = choose the programs yourself, q = stop: '
        read -r answer <"$answers" || exit 1
        case "$answer" in
            '' | [Yy]*) break ;;
            [Qq]* | [Nn]*) exit ;;
            [Cc]*) choosing=yes && decide && choosing=no && show_plan ;;
        esac
    done
fi

if [ "$pm" != nix ] && [ -n "$pm" ]; then
    install_wanted
    install_builds
    title "Settings of your system"
    set_up_services
    set_up_extras
fi
connect_hyprland
test_shell

if [ -n "$problems" ]; then
    title "Not everything worked"
    say "${problems#?}"
else
    say "Everything works."
fi
others=$(doubled)
[ -z "$others" ] || say "" "Your Hyprland config also starts$others, which the shell replaces. See \"Other programs that do the same\" in docs/troubleshooting.md"
[ -d /run/systemd/system ] || pgrep -x pipewire >/dev/null || say "" "Without systemd, PipeWire has to be started by your Hyprland config for sound: pipewire, wireplumber and pipewire-pulse."

if [ -z "$problems" ] && [ -n "${HYPRLAND_INSTANCE_SIGNATURE:-}" ] && ! pgrep -u "$(id -u)" -f 'ags\.js' >/dev/null; then
    if ask "Start the shell now?" y; then
        hyprctl reload >/dev/null
        setsid "$shell/system/run.sh" >/dev/null 2>&1 &
    fi
elif [ -z "$problems$HYPRLAND_INSTANCE_SIGNATURE" ]; then
    say "" "Log out, and choose Hyprland when you log in. The shell starts with it. Super+, opens its settings."
fi
[ -z "$problems" ]
