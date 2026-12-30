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

With it there are two modes, automatic and full speed, because many laptops have nothing else. It is known to work on an HP Victus. ThinkPad and ASUS are untested. For other laptops, Customize > System > Hardware
takes the file of the fan mode. Starting the shell never changes the fans.

Custom speeds and fan curves are left to [CoolerControl](https://docs.coolercontrol.org). If a fan of this PC takes any
speed and CoolerControl is installed, the sidebar opens it instead of showing the two modes, so that they don't get in
each other's way. Otherwise nothing about it is shown. "What was found" in Customize > System > Hardware says which
one it is.

The rule used to be called `90-ags-hp-controls.rules`. An installed one keeps working.

To try changes without touching fans, power profile, refresh rate, brightness, GPU mode or the login screen, start it
with `AGS_SHELL_SAFE=1 system/run.sh`.

## Other programs that do the same

The shell replaces some programs that you may start in `hyprland.lua`. Take them out there, or you have both:

| Program | What happens |
| --- | --- |
| Waybar and other bars | Both bars are shown, below each other |
| Dunst, Mako, SwayNC | The shell stops them when it starts, because only one program can show notifications |
| `hypridle`, `swayidle` | Yours keeps running. "Lock and sleep automatically" in Customize > Power only works after you stop it |
| `hyprsunset`, `wlsunset`, `gammastep` | Night light stops yours when you switch it on or off |
| `awww`, `swww`, `hyprpaper`, `swaybg` | The shell uses one of them for the wallpaper, see Customize > System > Programs. A second one can cover it |
| `cliphist` | The shell starts it for the clipboard history. Your own line for it isn't needed |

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

## Lock screen

Locking needs `hyprlock`. Without it Super+L only says so, and the PC goes to sleep without locking.

It checks the password with PAM and the rules in `/etc/pam.d/hyprlock`, which come with it. On NixOS add
`security.pam.services.hyprlock = {};`. What it says is in `~/.cache/ags-shell/hyprlock.log`.

If the buttons at the bottom are missing, `system/shell.lua` isn't loaded, see [Hyprland](../README.md#hyprland).

"Log out" on the lock screen ends the whole login, also the console that Hyprland was started from. When Hyprland crashes,
only that console could be left, still logged in. So start it with `exec Hyprland` there, and not just `Hyprland`.

With several lock screens at once, for example your own `hyprlock` shortcut besides the shell, only the newest is shown,
and one correct password unlocks. The shell ends the others then.

## If the lock screen crashes

The shell starts `hyprlock` again by itself, after two crashes with only a password field, and then every 5 seconds. If
Hyprland still shows a red "lockscreen died" screen, switch to a TTY (Ctrl+Alt+F3), log in, then:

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

If there is only a text console after logging out, greetd was probably updated or reinstalled while it was running. Restart the
PC. Customize > Lock screen tells you when that is needed.

Without the shell, `sudo cp /etc/greetd/config.toml.before-ags-login /etc/greetd/config.toml` does the same.

## Going back to the old shell

```sh
ags quit; git -C ~/.config/ags checkout old-v1; ags run
```
