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
the shell may write the fan mode of the laptop's driver. This rule allows it for administrators, which are the group
`wheel` or `sudo`, on HP, ThinkPad and ASUS laptops:

```sh
sudo install -m644 ~/.config/ags/system/90-ags-fans.rules /etc/udev/rules.d/
sudo udevadm control --reload
sudo udevadm trigger --action=add -s hwmon
```

It is known to work on an HP Victus. ThinkPad and ASUS are untested. For other laptops, Customize > System > Hardware
takes the file of the fan mode. Starting the shell never changes the fans.

The rule used to be called `90-ags-hp-controls.rules`. An installed one keeps working.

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
hyprctl eval 'hl.clear_crashed_lockscreen()'
```

Switch back with Ctrl+Alt+F1. If the shell is gone too, open a terminal and run `~/.config/ags/system/run.sh`.

## Login screen

If it doesn't come up within 20 seconds or crashes, the login from before takes over. Why is in
`/var/lib/ags-login/home/login.log` (read it with `sudo`). To get rid of it from a TTY (Ctrl+Alt+F3):

```sh
~/.config/ags/system/login/setup.sh remove
```

Without the shell, `sudo cp /etc/greetd/config.toml.before-ags-login /etc/greetd/config.toml` does the same.

## Going back to the old shell

```sh
ags quit; git -C ~/.config/ags checkout old-v1; ags run
```
