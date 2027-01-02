# A desktop PC with AMD parts and only the programs that every Linux has: no battery, backlight, Bluetooth or lock screen.
export TEST_DESKTOP_PC=1 SHELL_PATH=/tmp/basic
mkdir -p /tmp/basic
for name in bash sh env setsid pgrep ps grep sed awk find sort head tail cut tr cat ls cp mv rm mkdir ln chmod touch stat date id uname sleep seq wc echo printf true false test \
    dirname basename readlink realpath mktemp timeout kill tee xargs sha256sum du df getent hyprctl dbus-send busctl gsettings fc-list fc-match gjs python3 xkbcli locale bwrap; do
    [ ! -e "/usr/bin/$name" ] || ln -s "/usr/bin/$name" /tmp/basic/
done
rm -rf /sys/class/backlight/* /sys/class/hwmon/*
mkdir -p /sys/class/hwmon/hwmon{0,1,2}
cd /sys/class/hwmon
echo k10temp >hwmon0/name; echo 47000 >hwmon0/temp1_input; echo Tctl >hwmon0/temp1_label
# Like an HP laptop: the fans only know automatic and full speed.
echo hp >hwmon1/name; echo 2 >hwmon1/pwm1_enable; echo 1500 >hwmon1/fan1_input
echo amdgpu >hwmon2/name; echo 39000 >hwmon2/temp1_input
cd /
