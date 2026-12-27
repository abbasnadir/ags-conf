# AGS shell

Material You Hyprland shell for AGS v3 / GTK4. Colors come from the wallpaper via matugen.

It has a bar, a sidebar, an overview with app launcher, a lock screen, notifications, a music player, an AI chat, and a
window to customize all of it.

- [Requirements](#requirements), [Hyprland](#hyprland), [Customizing](#customizing), [Login screen](#login-screen)
- [I want to change ...](#i-want-to-change-)
- [Hardware and troubleshooting](docs/troubleshooting.md): fans, power profiles, web tab on Ubuntu, lock screen, going
  back to the old shell

## Requirements

`aylurs-gtk-shell` 3, `libastal-*` (hyprland, battery, bluetooth, tray, mpris, notifd,
wireplumber, apps, powerprofiles, auth), `networkmanager` (with `libnm`), `power-profiles-daemon` or `tuned-ppd`, `gtk4-layer-shell`, `gtk4-session-lock`, `webkitgtk-6.0`,
`cliphist`, `wl-clipboard`, Material Symbols Rounded + Google Sans Flex fonts (falls back to
Adwaita Sans / Roboto). Hyprland 0.57 or newer with a Lua config.

It runs on any Linux distribution that has these, on laptops and desktops. Folders, programs and hardware are looked
up instead of assumed, and what a PC doesn't have is hidden. Other desktops than Hyprland don't work: windows,
workspaces and shortcuts all come from it.

One program for each of these jobs. The first one is the default, the others are used when it isn't
installed, and Customize > System can pick any of them or your own command:

| Job | Programs |
| --- | --- |
| Terminal | `kitty`, `foot`, `alacritty`, `ghostty`, `wezterm`, `konsole`, `gnome-terminal`, `xterm` |
| Wallpaper | `awww`, `swww`, `hyprpaper`, `swaybg` |
| Colors from the wallpaper | `matugen` (4 or newer is best), built-in |
| Screenshot | `grim` + `slurp`, `hyprshot`, `grimblast` |
| After a screenshot | `satty`, `swappy`, save and copy |
| Color picker | `hyprpicker`, `grim` + `slurp` |
| Night light | `hyprsunset`, `wlsunset`, `gammastep` |
| Brightness | `brightnessctl`, `light` |
| Calculator | `qalc` (libqalculate), `bc` |
| Locking and screen off when idle (optional) | `hypridle`, `swayidle` |
| Login screen (optional) | `greetd` |
| Waves in the music player (optional) | `pw-record` (PipeWire), `parec` |
| GPU switching (optional) | `envycontrol`, `supergfxctl` |

`gtksourceview5` is optional and adds line numbers and colors to the CSS editor.

## Hyprland

`system/shell.lua` holds the media keys, layer rules and autostart, and loads the shortcuts. Link it:

```sh
mkdir -p ~/.config/hypr/ags
ln -s ~/.config/ags/system/shell.lua ~/.config/hypr/ags/shell.lua
ln -s ~/.config/ags/system/before.lua ~/.config/hypr/ags/before.lua
```

Make this the first line of `~/.config/hypr/hyprland.lua`. It lets the shell read the shortcuts in that file, so
that it can show, change and respect them:

```lua
pcall(require, "ags.before")
```

Then add this to the end of `~/.config/hypr/hyprland.lua`:

```lua
require("ags.shell")
hl.on("hyprland.start", function() hl.exec_cmd(os.getenv("HOME") .. "/.config/ags/system/run.sh") end)
```

Your `hyprland.lua` comes first. The shell reads its shortcuts, again after every change of the file, and shows them
everywhere together with its own. If the file already has a shortcut for something, such as a screenshot or a
workspace, that is the one you see. A default from the table below is only used when the file doesn't use those keys
or already do the same.

The shell never writes to `hyprland.lua`, because one mistake in it can leave you without any shortcuts. What you
change in Customize is saved with the other settings, and written for Hyprland to `~/.config/ags-shell/hyprland/`:
`changes.lua` for shortcuts of `hyprland.lua`, and `binds.lua` for those of the shell. Editing `hyprland.lua` yourself is fine. Hyprland shows an error at the top of
the screen when something is wrong with it.

| Keys | Action |
| --- | --- |
| Super+Tab | Overview |
| Super+R | App launcher: all apps, type to filter (`>` run, `=` calculator, `;` clipboard) |
| Super+N | Sidebar |
| Super+L | Lock |
| Super+Escape | Session menu |
| Super+, | Customize |
| Super+/ | List of all shortcuts |
| Super+S / Super+A | Magic workspaces (Customize > Workspaces) |
| Super+W / Super+Shift+W | Wallpaper picker / random wallpaper |
| Print / Shift+Print | Screenshot region / screen |

Extra keys that only some keyboards have, such as the Copilot key, have no default. Give them something to do with
Customize > Shortcuts > Add a shortcut.

Everything is also reachable from scripts: `ags request help`.

Start the shell with `system/run.sh` instead of `ags run`: it stops other notification daemons, logs to
`~/.local/state/ags-shell/ags.log`, restarts the shell after a crash and locks the screen again if it
was locked. `ags quit` stops it for good.

## Customizing

Open the Customize window with Super+, , a right-click on an empty part of the bar, or the sliders
button in the sidebar. Changes apply at once and are saved in `~/.config/ags-shell/settings.json`.
It starts with a tile for each page, with a small drawing of where on the screen it is. The search at the top finds every
single option. Until the shell restarts, it opens again where you left it.

- **Personalization**: the whole shell. Ready-made themes, each in dark and light with matching wallpapers, your own
  saved themes, single colors, roundness, font, screen corners, and animations of the shell and of windows.
  - **Wallpaper**: the picture, how it fills the screen, its folder, and a new one every hour or day.
- **Lock screen**: picture, blur and darkness, place, clock, date, your own text and picture, the password field, and
  which parts are shown. "Show it" opens it without locking. It can be the [login screen](#login-screen) too.
- **Bar**: drag the items to where you want them on the top and bottom bar. Each bar has a screen with its shape, sizes
  and background, and can be copied to the other. Click an item for its own options: icon, color, background, format and
  size of the clock, which status icons show, how workspaces look, middle and right click commands.
  - **Battery**: icon, percentage, charge line and filled bar, with their own colors for high, medium, low, charging, a
    second color for a gradient and the part that is used up. The head, which is the end of the charge, has its own color,
    shape and size. Also when the color changes.
- **Sidebar**: drag the parts to sort them and click one to change what is in it and how it looks, such as the quick
  buttons, the performance card, or the first day of the week. Below that are side, width and background of the sidebar.
- **Windows**: overview with the web search, music player, notifications, AI chat, volume display, power menu and the
  others, each with all of its options. "All windows" changes their backgrounds together, and each can still have its own.

  Every background has color, gradient, opacity, picture, corners, border and text color.
- **Workspaces**: name, icon, color, look and shortcuts of each workspace. The bar shows
  the workspaces in use, as many as there is room for, and the overview always has an empty one. Add, remove and drag
  magic workspaces.
- **Shortcuts**: click one and press the new keys, or delete it. "Add a shortcut" gives keys to an app, a command or
  anything the shell can do. It warns when they are already used. Everything in `hyprland.lua` is there too.
- **Power**: locking, screen off and sleep when nobody uses the PC, what sleep means, what the power button and
  the lid do, and what Gaming and Battery mode change.
- **System**: which program does each job, and the hardware that was found.
- **Custom CSS**: your own styles for any part of the shell, with a searchable list of every class. The
  same list is in [docs/css.md](docs/css.md).

Model thoughts can be turned off in the AI chat's settings, and blur and opacity of the chat are there too.

Colors are picked from a color field, as a hex value or from the screen. "Default" is what the theme says.

## Login screen

The lock screen can also be where you log in when the PC starts. It needs [greetd](https://git.sr.ht/~kennylevinsen/greetd),
which checks the password and starts your desktop. Turn it on in Customize > Lock screen, or with:

```sh
~/.config/ags/system/login/setup.sh install   # or remove, or status
```

It asks for your password, because it copies the login screen to `/usr/local/share/ags-login` and changes
`/etc/greetd/config.toml`. The old file is kept next to it. If the login screen doesn't come up or crashes, the login that
greetd used before takes over. `remove` puts everything back.

It follows what you change in Customize: the shell copies the look, the picture and the keyboard layout to
`/var/lib/ags-login/look`, where everybody on the PC can read them. Changes of its code need "Update" on the same page.

## Good to know

- **Networks**: the Wi-Fi page of the sidebar joins networks, also those with a user name (schools, companies) or a
  hidden name. Passwords are saved by NetworkManager. A network that wants you to sign in on a web page opens that
  page in your browser by itself. "Saved networks and VPN" has passwords, addresses, DNS, connecting by itself, and
  adds a VPN from an `.ovpn` or WireGuard `.conf` file.
- **Bluetooth**: the page shows codes and asks for PINs while pairing. Switch on "Visible to other devices" to pair from
  your phone.
- **AI chats**: every chat is kept in `~/.config/ags-shell/ai-chats`. The clock button in the chat lists them.
- **Wallpapers**: add, rename, edit or delete pictures while the shell runs, it follows. It keeps a copy of the current
  one, so deleting the picture doesn't leave you with a black screen.
- **Your files**: everything you customize is in `~/.config/ags-shell/`, so copying that folder is a backup, also for
  another PC. Only what is secret or belongs to the system isn't in it: API keys are in the keyring, logins of the Web
  tab in `~/.local/share/ags-ai-chat`, and networks in NetworkManager.

  | File or folder | What it is |
  | --- | --- |
  | `settings.json` | Everything from the Customize window, with shortcuts, themes and tasks |
  | `css/` | Your own styles |
  | `ai-chats/` | Chats with the AI |
  | `web-chats.json` | Chatbots of the Web tab |
  | `hyprland/` | Made from `settings.json` for Hyprland, don't edit |
- **Settings**: `~/.config/ags-shell/settings.json` is only read at the start. Run `ags quit` before you edit it by hand,
  or the running shell overwrites your change. A damaged file is kept as `settings.json.broken` and the last good
  one is used.

## I want to change ...

| ... | Look in |
| --- | --- |
| an item in the bar | `bar/items/` |
| Wi-Fi, Bluetooth, sound, calendar or the buttons in the sidebar | `sidebar/`, one folder for each |
| the login screen | `windows/lock/login/`, and `system/login/` for how it is started |
| the lock screen, overview, notifications, AI chat, power menu ... | `windows/`, one folder for each |
| colors, sizes and shapes | `styles/`, in the same folders |
| a page of the Customize window | `windows/settings/pages/` |
| the default of an option | `shared/settings/options.ts` |
| how something works behind the scenes (network, battery, theme ...) | `shared/services/` |
| what `ags request ...` can do | `commands/` |
| media keys, layer rules | `system/shell.lua` |

`bar/`, `sidebar/` and `windows/` only use their own files and `shared/`, so changing one doesn't break another.

- [docs/architecture.md](docs/architecture.md): how the parts work together
- [docs/adding-features.md](docs/adding-features.md): add a bar item, a sidebar part, a window, an option or a command
- [docs/styling.md](docs/styling.md): change the look
- [docs/css.md](docs/css.md): every class and color
