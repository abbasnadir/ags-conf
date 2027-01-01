# Package managers, and what everything is called in them. Used by install.sh.
# A new distribution needs a column in the table, and its commands in the functions below it.

# "=" has the same name as in the first column, "-" isn't packaged there. Several packages are separated by commas.
# What isn't in the repositories of a PC is left out by itself, so names that only newer versions have are fine.
table='
thing          pacman               dnf                    zypper                      apt                          xbps                 apk                      emerge
hyprland       =                    =                      =                           =                            =                    =                        gui-wm/hyprland
portal         xdg-desktop-portal-hyprland xdg-desktop-portal-hyprland xdg-desktop-portal-hyprland xdg-desktop-portal-hyprland xdg-desktop-portal-hyprland xdg-desktop-portal-hyprland gui-libs/xdg-desktop-portal-hyprland
graphics       mesa                 mesa-dri-drivers       Mesa-dri                    libgl1-mesa-dri              mesa-dri             mesa-dri-gallium,mesa-egl media-libs/mesa
logind         -                    -                      -                           -                            elogind              elogind,polkit-elogind   sys-auth/elogind
bash           =                    =                      =                           =                            =                    =                        app-shells/bash
curl           =                    =                      =                           =                            =                    =                        net-misc/curl
pgrep          procps-ng            procps-ng              procps                      procps                       procps-ng            procps-ng                sys-process/procps
setsid         util-linux           util-linux             util-linux                  util-linux                   util-linux           util-linux-misc          sys-apps/util-linux
fc-list        fontconfig           fontconfig             fontconfig                  fontconfig                   fontconfig           fontconfig               media-libs/fontconfig
xdg-open       xdg-utils            xdg-utils              xdg-utils                   xdg-utils                    xdg-utils            xdg-utils                x11-misc/xdg-utils
gjs            =                    =                      =                           =                            =                    =                        dev-libs/gjs
Gtk-4.0        gtk4                 gtk4                   typelib-1_0-Gtk-4_0         gir1.2-gtk-4.0               gtk4                 gtk4.0                   gui-libs/gtk
Gtk4LayerShell-1.0 gtk4-layer-shell gtk4-layer-shell       typelib-1_0-Gtk4LayerShell-1_0 gir1.2-gtk4layershell-1.0 gtk4-layer-shell     gtk4-layer-shell         gui-libs/gtk4-layer-shell
Gtk4SessionLock-1.0 gtk4-layer-shell gtk4-layer-shell      typelib-1_0-Gtk4SessionLock-1_0 gir1.2-gtk4sessionlock-1.0 gtk4-layer-shell   gtk4-layer-shell         gui-libs/gtk4-layer-shell
cairo-1.0      gobject-introspection-runtime gobject-introspection girepository-1_0    gir1.2-freedesktop           gobject-introspection gobject-introspection   dev-libs/gobject-introspection
GdkPixbuf-2.0  gdk-pixbuf2          gdk-pixbuf2            typelib-1_0-GdkPixbuf-2_0   gir1.2-gdkpixbuf-2.0         gdk-pixbuf           gdk-pixbuf               x11-libs/gdk-pixbuf
Soup-3.0       libsoup3             libsoup3               typelib-1_0-Soup-3_0        gir1.2-soup-3.0              libsoup3             libsoup3                 net-libs/libsoup
Secret-1       libsecret            libsecret              typelib-1_0-Secret-1        gir1.2-secret-1              libsecret            libsecret                app-crypt/libsecret
NM-1.0         libnm                NetworkManager-libnm   typelib-1_0-NM-1_0          gir1.2-nm-1.0                libnm                libnm                    net-misc/networkmanager
nmcli          networkmanager       NetworkManager,NetworkManager-wifi NetworkManager network-manager NetworkManager networkmanager,networkmanager-cli,networkmanager-wifi net-misc/networkmanager
tls            glib-networking      glib-networking        glib-networking             glib-networking              glib-networking      glib-networking          net-libs/glib-networking
upower         =                    =                      =                           =                            =                    =                        sys-power/upower
bluetoothctl   bluez,bluez-utils    bluez                  bluez                       bluez                        bluez                bluez                    net-wireless/bluez
pw-record      pipewire,pipewire-audio pipewire,pipewire-utils pipewire,pipewire-tools pipewire,pipewire-bin        pipewire             pipewire,pipewire-tools  media-video/pipewire
wpctl          wireplumber          wireplumber            wireplumber                 wireplumber                  wireplumber          wireplumber              media-video/wireplumber
sound          pipewire-pulse       pipewire-pulseaudio    pipewire-pulseaudio         pipewire-pulse               pipewire             pipewire-pulse           media-video/pipewire
wl-copy        wl-clipboard         wl-clipboard           wl-clipboard                wl-clipboard                 wl-clipboard         wl-clipboard             gui-apps/wl-clipboard
icons          adwaita-icon-theme   adwaita-icon-theme     adwaita-icon-theme          adwaita-icon-theme           adwaita-icon-theme   adwaita-icon-theme       x11-themes/adwaita-icon-theme
sass           dart-sass            dart-sass              dart-sass                   dart-sass                    dart-sass            dart-sass                dev-lang/dart-sass
matugen        =                    =                      =                           =                            =                    =                        x11-misc/matugen
kitty          =                    =                      =                           =                            =                    =                        x11-terms/kitty
foot           =                    =                      =                           =                            =                    =                        gui-apps/foot
alacritty      =                    =                      =                           =                            =                    =                        x11-terms/alacritty
ghostty        =                    =                      =                           =                            =                    =                        x11-terms/ghostty
wezterm        =                    =                      =                           =                            =                    =                        x11-terms/wezterm
konsole        =                    =                      =                           =                            =                    =                        kde-apps/konsole
awww           =                    =                      =                           =                            =                    =                        gui-apps/awww
swww           =                    =                      =                           =                            =                    =                        gui-apps/swww
hyprpaper      =                    =                      =                           =                            =                    =                        gui-apps/hyprpaper
swaybg         =                    =                      =                           =                            =                    =                        gui-apps/swaybg
grim           =                    =                      =                           =                            =                    =                        gui-apps/grim
slurp          =                    =                      =                           =                            =                    =                        gui-apps/slurp
satty          =                    =                      =                           =                            =                    =                        gui-apps/satty
swappy         =                    =                      =                           =                            =                    =                        gui-apps/swappy
hyprpicker     =                    =                      =                           =                            =                    =                        gui-apps/hyprpicker
hyprsunset     =                    =                      =                           =                            =                    =                        gui-apps/hyprsunset
wlsunset       =                    =                      =                           =                            =                    =                        gui-apps/wlsunset
gammastep      =                    =                      =                           =                            =                    =                        x11-misc/gammastep
hyprlock       =                    =                      =                           =                            =                    =                        gui-apps/hyprlock
hypridle       =                    =                      =                           =                            =                    =                        gui-apps/hypridle
swayidle       =                    =                      =                           =                            =                    =                        gui-apps/swayidle
cliphist       =                    =                      =                           =                            =                    =                        app-misc/cliphist
qalc           libqalculate         libqalculate           qalculate                   qalc                         libqalculate         qalc                     sci-libs/libqalculate
bc             =                    =                      =                           =                            =                    =                        app-alternatives/bc
brightnessctl  =                    =                      =                           =                            =                    =                        app-misc/brightnessctl
power-profiles-daemon =             =                      =                           =                            =                    =                        sys-power/power-profiles-daemon
tuned-ppd      =                    =                      =                           =                            =                    =                        -
WebKit-6.0     webkitgtk-6.0        webkitgtk6.0           typelib-1_0-WebKit-6_0      gir1.2-webkit-6.0            libwebkitgtk60       webkit2gtk-6.0           net-libs/webkit-gtk:6
keyring        gnome-keyring        gnome-keyring          gnome-keyring               gnome-keyring                gnome-keyring        gnome-keyring            gnome-base/gnome-keyring
GtkSource-5    gtksourceview5       gtksourceview5         typelib-1_0-GtkSource-5     gir1.2-gtksource-5           gtksourceview5       gtksourceview5           gui-libs/gtksourceview:5
greetd         =                    =                      =                           =                            =                    greetd,greetd-agreety,greetd-agreety-config gui-libs/greetd
'

# What AGS and Astal are built with. AGS also loads one file of gtk4-layer-shell that only its development package has.
build_packages() {
    case "$pm" in
        pacman) echo base-devel meson vala go python gobject-introspection glib2-devel wayland-protocols json-glib gtk4 gtk4-layer-shell libsoup3 wireplumber pipewire ;;
        dnf) echo gcc meson ninja-build vala valadoc golang python3 tar gzip gobject-introspection-devel glib2-devel wayland-devel wayland-protocols-devel json-glib-devel gtk4-devel gtk4-layer-shell-devel libsoup3-devel gdk-pixbuf2-devel wireplumber-devel pipewire-devel ;;
        zypper) echo gcc meson ninja vala valadoc valadoc-doclet-html go python3 tar gzip gobject-introspection-devel glib2-devel wayland-devel wayland-protocols-devel json-glib-devel gtk4-devel gtk4-layer-shell-devel libsoup-devel gdk-pixbuf-devel wireplumber-devel pipewire-devel ;;
        apt) echo build-essential meson valac valadoc golang-go python3 gobject-introspection libgirepository1.0-dev libglib2.0-dev libwayland-dev wayland-protocols libjson-glib-dev libgtk-4-dev libgtk4-layer-shell-dev libsoup-3.0-dev libgdk-pixbuf-2.0-dev libwireplumber-0.5-dev libpipewire-0.3-dev ;;
        xbps) echo base-devel meson vala valadoc go python3 gobject-introspection libglib-devel wayland-devel wayland-protocols json-glib-devel gtk4-devel gtk4-layer-shell-devel libsoup3-devel gdk-pixbuf-devel wireplumber-devel pipewire-devel ;;
        apk) echo build-base meson vala go python3 gobject-introspection-dev glib-dev wayland-dev wayland-protocols json-glib-dev gtk4.0-dev gtk4-layer-shell-dev libsoup3-dev gdk-pixbuf-dev wireplumber-dev pipewire-dev ;;
        emerge) echo dev-build/meson dev-lang/vala dev-lang/go dev-libs/gobject-introspection dev-libs/wayland-protocols dev-libs/json-glib ;;
    esac
}

find_package_manager() {
    distro=$(. /etc/os-release 2>/dev/null && echo "${PRETTY_NAME:-$ID}")
    ids=$(. /etc/os-release 2>/dev/null && echo " ${ID:-} ${ID_LIKE:-} ")
    case "$ids" in
        *" nixos "*) pm=nix ;;
        *" arch "* | *" artix "*) pm=pacman ;;
        *suse*) pm=zypper ;;
        *" fedora "* | *" rhel "*) pm=dnf ;;
        *" debian "* | *" ubuntu "*) pm=apt ;;
        *" void "*) pm=xbps ;;
        *" alpine "*) pm=apk ;;
        *" gentoo "*) pm=emerge ;;
        *) pm= ;;
    esac
    # These replace the whole system at once, and their package managers can't add to the running one.
    [ ! -e /run/ostree-booted ] || pm=
}

# Small systems may lack this one, and nothing here works without it.
get_awk() {
    command -v awk >/dev/null || install_packages "$([ "$pm" = emerge ] && echo sys-apps/gawk || echo gawk)"
}

# Names of the packages for a thing
packages_of() {
    printf '%s\n' "$table" | awk -v thing="$1" -v pm="$pm" '
        $1 == "thing" { for (i = 2; i <= NF; i++) if ($i == pm) column = i }
        $1 == thing && column && $column != "-" { name = $column == "=" ? $1 : $column; gsub(",", " ", name); print name }
    '
}

refresh_packages() {
    case "$pm" in
        # Without -u, a later install would be a partial upgrade. So only when there is no list at all.
        pacman) ls /var/lib/pacman/sync/*.db >/dev/null 2>&1 || as_root pacman -Sy ;;
        dnf) as_root dnf -q makecache ;;
        zypper) as_root zypper -q refresh ;;
        apt) as_root apt-get -q update ;;
        xbps) as_root xbps-install -S ;;
        apk) as_root apk -q update ;;
        emerge) [ -d /var/db/repos/gentoo/profiles ] || as_root emerge --sync --quiet || as_root emerge-webrsync ;;
    esac
}

# Reads which packages of the table the repositories have. One question for all, because some take seconds for each.
read_known() {
    names=$(printf '%s\n' "$table" | awk 'NR > 2 { print $1 }' | while read -r thing; do packages_of "$thing"; done | tr ' ' '\n' | sort -u)
    # Without quotes, because each name is an argument
    known=$(
        case "$pm" in
            pacman) pacman -Slq ;;
            dnf) dnf -q repoquery --qf '%{name}\n' $names ;;
            zypper) zypper -q --no-refresh search -t package --match-exact $names | awk -F '|' '{ gsub(" ", "", $2); print $2 }' ;;
            apt) LC_ALL=C apt-cache policy $names | awk '/^[^ ]/ { name = $1; sub(":$", "", name) } /Candidate:/ && $2 != "(none)" { print name }' ;;
            xbps) for name in $names; do xbps-query -R "$name" >/dev/null && echo "$name"; done ;;
            apk) apk search -xq $names ;;
            emerge) for name in $names; do [ -z "$(portageq best_visible / "$name")" ] || echo "$name"; done ;;
        esac 2>/dev/null | sort -u
    )
}

# Whether the repositories have everything for a thing
available() {
    needed=$(packages_of "$1")
    [ -n "$needed" ] || return 1
    for name in $needed; do
        printf '%s\n' "$known" | grep -xF -- "$name" >/dev/null || return 1
    done
}

# Version of Hyprland that the repositories have
hyprland_offer() {
    case "$pm" in
        pacman) LC_ALL=C pacman -Si hyprland | sed -n 's/^Version *: //p' | head -1 ;;
        dnf) dnf -q repoquery --latest-limit 1 --qf '%{version}\n' hyprland | tail -1 ;;
        zypper) LC_ALL=C zypper -q --no-refresh info hyprland | sed -n 's/^Version *: //p' ;;
        apt) LC_ALL=C apt-cache policy hyprland | sed -n 's/.*Candidate: //p' | grep -v none ;;
        xbps) xbps-query -R -p pkgver hyprland | sed 's/^hyprland-//' ;;
        apk) apk search -x hyprland | sed -n 's/^hyprland-//p' | tail -1 ;;
        emerge) portageq best_visible / gui-wm/hyprland | sed 's/.*hyprland-//' ;;
    esac 2>/dev/null
}

# Where Hyprland comes from when the distribution doesn't have it. These are the ones in the wiki of Hyprland.
hyprland_source() {
    case "$pm" in
        dnf) echo "https://copr.fedorainfracloud.org/coprs/lionheartp/Hyprland" ;;
        xbps) echo "https://mirror.black-hole.dev" ;;
        emerge) echo "hyproverlay and GURU" ;;
    esac
}

# Version of Hyprland there, for the ones that can be asked before they are added
source_offer() {
    [ "$pm" != xbps ] || xbps-query -M --repository="https://mirror.black-hole.dev/$(xbps-uhelper arch)" -p pkgver hyprland 2>/dev/null | sed 's/^hyprland-//'
}

# Whether you have it already. Then it isn't removed again when it doesn't help.
has_hyprland_source() {
    case "$pm" in
        dnf) is_file /etc/yum.repos.d/*lionheartp*Hyprland*.repo ;;
        xbps) grep -rqs '^repository=.*mirror\.black-hole\.dev' /etc/xbps.d ;;
        *) false ;;
    esac
}

add_hyprland_source() {
    had_source=no new_repositories=
    ! has_hyprland_source || { had_source=yes && return; }
    case "$pm" in
        dnf)
            dnf copr --help >/dev/null 2>&1 || as_root dnf -y install 'dnf-command(copr)'
            as_root dnf -y copr enable lionheartp/Hyprland
            ;;
        xbps)
            echo "repository=https://mirror.black-hole.dev/$(xbps-uhelper arch)" | as_root tee /etc/xbps.d/10-hyprland.conf >/dev/null
            # Shows the key of the repository, and asks about it
            as_root xbps-install -S <"$answers"
            ;;
        emerge)
            command -v git >/dev/null && eselect repository help >/dev/null 2>&1 || as_root emerge -q app-eselect/eselect-repository dev-vcs/git
            for name in hyproverlay guru; do
                eselect repository list -i | grep -w "$name" >/dev/null || new_repositories="$new_repositories $name"
            done
            # shellcheck disable=SC2086
            [ -z "$new_repositories" ] || as_root eselect repository enable $new_repositories || return 1
            as_root emaint sync -r hyproverlay && as_root emaint sync -r guru || return 1
            # Both only have packages that Gentoo calls testing.
            printf '%s\n' '*/*::hyproverlay ~*' '*/*::guru ~*' | as_root tee /etc/portage/package.accept_keywords/ags-shell >/dev/null
            printf '%s\n' '*/* introspection vala wayland' 'media-video/pipewire sound-server' 'dev-lang/vala valadoc' | as_root tee /etc/portage/package.use/ags-shell >/dev/null
            ;;
    esac
}

remove_hyprland_source() {
    [ "$had_source" = no ] || return 0
    case "$pm" in
        dnf) as_root dnf -y copr remove lionheartp/Hyprland ;;
        xbps) as_root rm -f /etc/xbps.d/10-hyprland.conf ;;
        emerge)
            # shellcheck disable=SC2086
            [ -z "$new_repositories" ] || as_root eselect repository remove -f $new_repositories
            as_root rm -f /etc/portage/package.accept_keywords/ags-shell /etc/portage/package.use/ags-shell
            ;;
    esac
}

# Some distributions break when only a part is updated.
updates_everything() {
    case "$pm" in pacman | xbps) true ;; *) false ;; esac
}

update_everything() {
    case "$pm" in
        pacman) as_root pacman -Syu --noconfirm ;;
        # It has to update itself first.
        xbps) as_root xbps-install -Suy xbps && as_root xbps-install -Suy ;;
    esac
}

install_packages() {
    case "$pm" in
        pacman) as_root pacman -S --needed --noconfirm "$@" ;;
        dnf) as_root dnf -y install "$@" ;;
        zypper) as_root zypper -n install "$@" ;;
        apt) as_root env DEBIAN_FRONTEND=noninteractive apt-get -y install "$@" ;;
        xbps) as_root xbps-install -y "$@" ;;
        apk) as_root apk add "$@" ;;
        # Also adds the settings that the packages need from each other to /etc/portage
        emerge) as_root emerge --noreplace --update --changed-use --autounmask=y --autounmask-keep-masks=y --autounmask-continue --quiet-build "$@" ;;
    esac
}

# Turns on a service now and for every start. Its name is different in some distributions, so all of them are given.
turn_on() {
    for name in "$@"; do
        if [ -d /run/systemd/system ]; then
            systemctl cat "$name.service" >/dev/null 2>&1 || continue
            as_root systemctl enable --now "$name.service"
        elif [ -f "/etc/init.d/$name" ] && command -v rc-update >/dev/null; then
            as_root rc-update add "$name" default && as_root rc-service "$name" start
        elif [ -d "/etc/sv/$name" ]; then
            [ -e "/var/service/$name" ] || as_root ln -s "/etc/sv/$name" /var/service/
        else
            continue
        fi
        return
    done
    return 1
}
