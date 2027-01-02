# Desktops that can be started, also broken ones
export XDG_DATA_DIRS=/tmp/share:/usr/share
mkdir -p /tmp/share/wayland-sessions /tmp/share/xsessions
desktop() { printf '[Desktop Entry]\nType=Application\nName=%s\nExec=%s\n%s\n' "$2" "$3" "$4" >"/tmp/share/$1.desktop"; }
desktop wayland-sessions/hyprland Hyprland Hyprland "DesktopNames=Hyprland"
desktop wayland-sessions/other "Other desktop" "/bin/true --flag %U" "DesktopNames=Other;GNOME;"
desktop wayland-sessions/hidden Hidden true "Hidden=true"
desktop wayland-sessions/gone Gone true "TryExec=/no/such/program"
desktop wayland-sessions/empty Empty ""
desktop xsessions/old "Old desktop" old-desktop
echo nonsense >/tmp/share/wayland-sessions/broken.desktop
