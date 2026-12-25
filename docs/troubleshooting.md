# Hardware and troubleshooting

## Power profiles, fans and other hardware

Power profiles go through the standard `org.freedesktop.UPower.PowerProfiles` service, so they work on
every PC where `power-profiles-daemon` (Arch, Ubuntu, Debian) or `tuned-ppd` (Fedora) runs:

```sh
sudo systemctl enable --now power-profiles-daemon
```

Without it the buttons are hidden. If the shell says that the system refused to switch, check
`powerprofilesctl` and `journalctl -u power-profiles-daemon`. Older versions of this shell came with a
udev rule that caused exactly that, installing the one below replaces it.

Sensors, GPUs, screens and the backlight are detected, and anything missing is hidden.

Linux has no standard service for fans, so the fan buttons are an optional extra. They only show up when
the shell may write the fan mode of the laptop's driver. That is known to work on an HP Victus, and this
rule allows it for the `wheel` group:

```sh
sudo install -m644 ~/.config/ags/system/90-ags-hp-controls.rules /etc/udev/rules.d/
sudo udevadm control --reload
sudo udevadm trigger --action=add -s hwmon
```

On systems without a `wheel` group (Debian, Ubuntu), put your own group in the rule before the last two commands:
`sudo sed -i "s/root:wheel/root:$(id -gn)/" /etc/udev/rules.d/90-ags-hp-controls.rules`

ThinkPad and ASUS drivers are looked for too, but they need their own rule and are untested. Starting the
shell never changes the fans.

To try changes without touching fans, power profile, refresh rate, brightness or GPU mode, start it
with `AGS_SHELL_SAFE=1 system/run.sh`.

## Web tab on Ubuntu

Ubuntu 23.10 and newer don't let programs make their own sandbox, which WebKit needs for web pages. If the Web tab
says so, allow it for `bwrap` with a file `/etc/apparmor.d/bwrap`:

```
abi <abi/4.0>,
include <tunables/global>
profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
}
```

Then run `sudo systemctl reload apparmor`.

## Lock screen password

The password is checked by PAM with the rules in `/etc/pam.d/astal-auth`, which come with Astal's auth library. If
they are missing, those of `hyprlock`, `swaylock`, `gtklock` or `login` are used. Without any of them the shell
refuses to lock, because no password would be accepted. On NixOS add `security.pam.services.astal-auth = {};`.

## If the lock screen crashes

`system/run.sh` restarts the shell and locks again by itself. If Hyprland still shows a red
"lockscreen died" screen, switch to a TTY (Ctrl+Alt+F3), log in, then:

```sh
export WAYLAND_DISPLAY=wayland-1 HYPRLAND_INSTANCE_SIGNATURE=$(ls /run/user/1000/hypr | head -1)
hyprctl eval 'hl.config({ misc = { allow_session_lock_restore = true } })'
ags quit; ags run --log-file /tmp/ags.log &
sleep 2; ags request lock
```

Switch back with Ctrl+Alt+F1 and unlock normally.

## Going back to the old shell

```sh
ags quit; git -C ~/.config/ags checkout main; ags run
```
