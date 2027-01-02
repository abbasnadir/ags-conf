# AGS shell

Material You Hyprland shell for AGS v3 / GTK4. Colors come from the wallpaper via matugen.

It has a bar, a sidebar, an overview with app launcher, a lock screen, notifications, a music player, an AI chat, and a
window to customize all of it.

- [Installing](#installing), [Requirements](#requirements), [Hyprland](#hyprland), [Customizing](#customizing), [Login screen](#login-screen)
- [I want to change ...](#i-want-to-change-)
- [Hardware and troubleshooting](docs/troubleshooting.md): fans, power profiles, web tab on Ubuntu, lock screen, going
  back to the old shell

## Installing

```sh
git clone https://github.com/abbasnadir/ags-conf.git ~/.config/ags
~/.config/ags/install.sh
```

It looks at your PC, shows what is missing, and asks before it installs anything. Press Enter to take what it suggests, or `c`
to choose the terminal, wallpaper program and others yourself. Changes to your system, such as turning on NetworkManager, the
login screen, and the lines in your `hyprland.lua`, have a question of their own, and that file is copied before.

If you downloaded the shell to another folder, it offers to move it to `~/.config/ags`, because Hyprland starts it from there.

Run it again whenever something is missing: it only does what is left. `install.sh --check` changes nothing, and
`install.sh --yes` doesn't ask.

| Distribution | |
| --- | --- |
| Arch and those based on it | Everything, with AGS from the AUR if you have `paru` or `yay`. Otherwise it is built, as on the others |
| Fedora | Asks to add the [COPR](https://copr.fedorainfracloud.org/coprs/lionheartp/Hyprland) that the Hyprland wiki names, because Fedora has no Hyprland |
| openSUSE Tumbleweed | Everything. Not Leap, which has no Hyprland that is new enough |
| Debian, Ubuntu and those based on them | Only versions with Hyprland 0.57, which are Debian testing and unstable, and Ubuntu 27.04 |
| Void | Asks to add the repository that the Hyprland wiki names, once that has Hyprland 0.57 |
| Gentoo | Asks to add the overlays `hyproverlay` and GURU, adds what the packages need to `/etc/portage`, and builds for hours |
| Alpine | Once it has Hyprland 0.57 |
| NixOS | Add [`system/install/nixos.nix`](system/install/nixos.nix) to your config first, the script says how |
| Others, and those that can't change while they run (Silverblue, Kinoite, Bazzite) | It says what is missing, and you install that yourself |

AGS and Astal are only in the AUR. Everywhere else they are built and put into `/usr/local`, which takes some minutes. See
[Removing it](docs/troubleshooting.md#removing-what-the-installer-built).

## Requirements

`install.sh` takes care of these. For doing it yourself:

`aylurs-gtk-shell` 3, `libastal-*` (hyprland, battery, bluetooth, tray, mpris, notifd,
wireplumber, apps, powerprofiles), `networkmanager` (with `libnm`), `power-profiles-daemon` or `tuned-ppd`, `gtk4-layer-shell`, `webkitgtk-6.0`,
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
| Lock screen (optional) | `hyprlock` |
| Locking and screen off when idle (optional) | `hypridle`, `swayidle` |
| Login screen (optional) | `greetd`, `gtk4-session-lock` |
| Waves in the music player (optional) | `pw-record` (PipeWire), `parec` |
| GPU switching (optional) | `envycontrol`, `supergfxctl` |
| Fan speeds and curves, on PCs that support them (optional) | `coolercontrol` |

`gtksourceview5` is optional and adds line numbers and colors to the CSS editor.

## Hyprland

`install.sh` asks to do this for you.

`system/hyprland/shell.lua` holds the layer rules and autostart, and loads the shortcuts, also those for volume and brightness. Link it:

```sh
mkdir -p ~/.config/hypr/ags
ln -s ~/.config/ags/system/hyprland/shell.lua ~/.config/hypr/ags/shell.lua
ln -s ~/.config/ags/system/hyprland/before.lua ~/.config/hypr/ags/before.lua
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

The shell reads the shortcuts of your `hyprland.lua` and shows them everywhere together with its own. It does so again as
soon as you save that file or any other that it loads with `require` or `dofile`, unless `misc.disable_autoreload` is on.

If the file already has a shortcut for something that the shell can do, such as a screenshot or a workspace, that is the
one you see, instead of the default from the table below. If both use the same keys for different things, the shell wins, except over a line that locks the PC: that one only stops when you choose so.
A notification says so when you save the file, and "Use this one" at the top of Customize > Shortcuts gives the keys
to your file, for as long as it uses them. The same thing on more than one shortcut is one row with all of its keys.

A shortcut is named after its `description`, if it has one, and otherwise after its command or Lua function:
`hl.bind("Print", hl.dsp.exec_cmd("grim"), { description = "Screenshot" })`. Those in a submap are listed too, but can only be
changed in the file.
When the same keys are in the file more than once, Hyprland does all of it. Each one is listed and says what else its keys do,
and can be changed or deleted without the others.

The shell never writes to `hyprland.lua`, because one mistake in it can leave you without any shortcuts. What you
change in Customize is saved with the other settings. From there it is checked and compiled for Hyprland into
`~/.cache/ags-shell/hyprland.lua`, so shortcuts work before the shell runs. That file holds only data, no code. Editing `hyprland.lua` yourself is fine. Hyprland shows an error at the top of
the screen when something is wrong with it.

So deleting or editing a shortcut of that file in Customize only switches it off there. Customize > Shortcuts > hyprland.lua
lists those, with line numbers, to bring them back or for you to delete in the file. Once a line is gone, what was
changed about it is forgotten. When you remove a program from the file, also remove
the shortcuts that use it. Hyprland names their lines if you forget one that is still in use.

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
| Volume, mute and brightness keys | What is on them |

Other keys that only some keyboards have, such as the Copilot key, have no default. Give them something to do with
Customize > Shortcuts.

Everything is also reachable from scripts: `ags request help`.

Start the shell with `system/run.sh` instead of `ags run`: it stops other notification daemons, logs to
`~/.cache/ags-shell/ags.log`, restarts the shell after a crash and locks the screen again if it
was locked. `ags quit` stops it for good.

## Customizing

Open the Customize window with Super+, , a right-click on an empty part of the bar, or the sliders
button in the sidebar. Changes apply at once and are saved in `~/.config/ags-shell/settings.json`.
It starts with a tile for each page, with a small drawing of where on the screen it is. The search at the top finds every
single option. Until the shell restarts, it opens again where you left it.

- **Themes**: click a theme to use it. Ready-made ones come in dark and light with matching wallpapers (Forest also has
  mossy bars with vines, ferns and mushrooms, and Panda bars of bamboo, pandas and a clock with ears), and you can save your own and share them
  as one file. Below them are single colors (also of the boxes behind things, and of what is open), roundness, screen corners,
  one font each for the shell, other apps and terminals with its size, weight and italics, and animations of the shell and of windows.
  - **What you change belongs to the theme that you use.** You see it at once, but it isn't in the theme before you click "Save" at the top of the window.
    "Discard" goes back to the theme as you saved it, and "Undo" takes back one step. Until you save, your changes stay after a restart, and when you pick another
    theme, the shell asks whether to save them first. The wallpaper window has "Save" too. Ready-made themes work the same way: "Reset to original" on the screen of a theme brings them back as they came.
  - **"From wallpaper" is special**: it takes its colors from whatever wallpaper you have, and keeps the one that you see when you click it. It can't be
    edited. A copy of it, or what you save as a new theme, is a normal theme that keeps its wallpaper and colors.
  - **Some things are the same in all themes**: what is in the bars and the sidebar, text size, clock format, names of workspaces, and everything that
    isn't about the look. "What changes with the theme" moves groups such as colors, wallpaper, font or the lock screen from one side to the other, and so does
    the small "This theme" button next to them.
  - **Pictures** lists every picture of the theme by where you see it: desktop and lock screen, hanging from the top bar, standing on the bottom one, and in the
    bars, windows and sidebar. You can change, delete and add them there, also those that come with a theme, and the round arrow brings those back as they came.
    The ones next to the bars can swing, grow, light up or move away from the mouse, and draw back while windows are open. Point at one in the list to see a
    frame around it on the screen.
  - **The pencil** on a theme opens what is in it: CSS, pictures and fonts. For a ready-made theme, it first asks if you want to edit a copy. When a ready-made theme changes with an
    update of the shell, you can update your copies of it too, and keep what you changed. CSS can also be on for all themes. The editor has a searchable list of
    every class, and examples to copy from, with the CSS of the Forest and Panda themes. "Inspect CSS" shows the
    name and the CSS of what is under the mouse. A style can also replace the
    clock on the lock screen and draw live values such as the battery. Four examples show how. Styles for all themes can use everything,
    also pictures, fonts and styles from the web, which are only downloaded after you said yes to each address. Styles of
    a theme can come from somebody else, so they can only use what is in the folder of the theme. The
    same list is in [docs/css.md](docs/css.md).
  - **Wallpaper**: the picture, for both modes or only for one, how it fills the screen, its folder, and a new one every hour or day.
- **Lock screen**: picture, blur and darkness, place, clock, date, your own text and picture, the password field, and
  which parts are shown. "Show it" opens it, and any key closes it.
  `hyprlock` does the locking, on all screens or one, and with a fingerprint reader if you like. It gets its look from
  here, or from your own `hyprlock.conf`. Music, battery and buttons are drawn over it by the shell: sleep, restart, shut
  down, and "Switch session", which goes to somebody else who is logged in, or logs out to another user or desktop. Until it is installed, locking is off and its buttons are hidden. The
  [login screen](#login-screen) can look the same.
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
  magic workspaces. Workspaces with a shortcut in your `hyprland.lua` are found too, and so are
  the ones with a name instead of a number (`name:mail`), the ones that always exist (`persistent`), and names from `default_name`.
- **Shortcuts**: "Your commands" each have a name, a command and its keys, and all three can be changed. Any command works, and
  stays on your PC when you share your settings. "Built in" is what the shell can do, where you only choose the keys: click
  them and press the new ones. The button next to the keys opens the command: your own ones can be edited there, and for
  the built-in ones it shows what they run. Extra keys, such as Calculator, work on their own. Letters need Super, Ctrl or Alt, or you couldn't type them anymore. It warns when keys
  are already used. The shortcuts in `hyprland.lua` are there too.
- **Power**: locking, screen off and sleep when nobody uses the PC, what sleep means, what the power button and
  the lid do, and what Gaming and Battery mode change.
- **System**: which program does each job, and the hardware that was found.

Model thoughts can be turned off in the AI chat's settings, and blur and opacity of the chat are there too.

Colors are picked from a color field, as a hex value or from the screen. "Default" is what the theme says.

## Login screen

A login screen for when the PC starts comes with the shell, and looks like the lock screen. It needs [greetd](https://git.sr.ht/~kennylevinsen/greetd),
which checks the password and starts your desktop. Turn it on in Customize > Lock screen, or with:

```sh
~/.config/ags/system/login/setup.sh install   # or remove, or status
```

It asks for your password, because it copies the login screen to `/usr/local/share/ags-login` and changes
`/etc/greetd/config.toml`. The old file is kept next to it. If the login screen doesn't come up or crashes, the login that
greetd used before takes over. `remove` puts everything back.

It starts every desktop that is installed. The ones for X11 need `startx` (`xorg-xinit` or `xinit`). To go to another
one from the lock screen, use "Switch session".

It needs `sudo`, `doas`, `run0` or `pkexec`. Restart the PC after turning it on or off, and after an update of greetd. Without
systemd, enable the service of greetd yourself. It doesn't work on NixOS, which doesn't let other programs change its config.

It follows what you change in Customize: the shell copies the look, the picture and the keyboard layout to
`/var/lib/ags-login/look`, where everybody on the PC can read them. Changes of its code need "Update" on the same page.

## Good to know

- **Networks**: the Wi-Fi page of the sidebar joins networks, also those with a user name (schools, companies) or a
  hidden name. Passwords are saved by NetworkManager. A network that wants you to sign in on a web page opens that
  page in your browser by itself. "Saved networks and VPN" has passwords, addresses, DNS, connecting by itself, and
  adds a VPN from an `.ovpn` or WireGuard `.conf` file.
  With the name of its server, a network of a school or company can't be faked to get your password.
- **Clipboard**: the launcher keeps what you copied, also after a restart. "Forget what you copied" in Customize > Power
  clears it whenever you log out.
- **Bluetooth**: the page shows codes and asks for PINs while pairing. Switch on "Visible to other devices" to pair from
  your phone.
- **AI chats**: every chat is kept in `~/.local/state/ags-shell/ai-chats`. The clock button in the chat lists them.
  With an address of your own for OpenAI-compatible services or Ollama, the chat asks once before it sends anything there.
- **Wallpapers**: add, rename, edit or delete pictures while the shell runs, it follows. Pictures that you use
  are copied to `~/.config/ags-shell/pictures`, so deleting one doesn't leave you with a black screen.
  The copies don't have the notes that phones hide in photos, such as the place and date. Yours stay as they are.
- **Fonts**: the system font and the terminal font are not saved with the shell. They are in the settings of the desktop and in
  `~/.config/fontconfig/conf.d/60-ags-shell-*.conf`, which "Default" deletes again. A font that an app chooses itself stays.
  Open GTK apps and kitty change by themselves, others when they are restarted.
  kitty always takes the regular weight; for another one, set `font_family` in its `kitty.conf`.
- **Your files**: there are three folders, and each has one job.

  | Folder | What is in it | When you delete it |
  | --- | --- | --- |
  | `~/.config/ags-shell` | How the shell looks and works: `settings.json` with the options from the Customize window, your themes with their CSS in `themes/`, what you saved in ready-made ones in `changes/`, `shortcuts.json` with a copy of your shortcuts if you share them, and copies of the pictures that you use in `pictures/` | Those options are back to default |
  | `~/.local/state/ags-shell` | What is yours: `shortcuts.json` with your shortcuts and magic workspaces, `ai.json` with your AI services, models and addresses, `ai-chats/`, `tasks.json`, `css/` with your styles for all themes, `css.json` with which of them are on, `css-web/` with what they use from the web, `web/` with the logins of the Web tab, `web-chats.json` with its chatbots, `commands.json` with commands that you typed and their shortcuts, and `allowed.json` with your answers to questions | It is gone, so keep it |
  | `~/.cache/ags-shell` | What the shell can make again: logs, thumbnails, colors, and compiled shortcuts | Nothing is lost |

  Run `ags quit` before you delete or replace one of them, or the running shell writes its settings again. Your
  shortcuts, AI services and styles for all themes stay when you delete the configuration. Commands for programs and bar items go to `commands.json.old`.

  To share your setup, copy `~/.config/ags-shell`. Wallpaper, lock screen picture, backgrounds and your
  themes come along, but not your profile picture, fonts, or your CSS for all themes. To share a style, copy it to one of your themes in
  Customize > Themes. Your shortcuts only come along after you turn on "Share my shortcuts" in
  Customize > Shortcuts, and only those for what the shell can do itself, never your commands. For a full backup, copy the second folder too, but don't share that one:
  whoever has it is logged in as you in the Web tab. Other accounts on the PC can't open it, but programs that run as you can,
  like all of your files. API keys are in the keyring, and networks in NetworkManager.
- **Themes**: "Save the current look as a new theme" in Customize > Themes makes a folder in `~/.config/ags-shell/themes` with everything
  that you see: colors, layout, and copies of the pictures, styles and fonts of the theme that you use. Your CSS for all themes and commands of
  bar items only come along when you turn that on. The share button of a theme makes one `.agstheme` file for others, who add it with
  "Add a theme" or `ags request theme add <file>`. "For everybody" only puts colors and layout into the file, so you can post it anywhere.
  "With everything" also has pictures, CSS, fonts and commands, so check that others may have them. Pictures and fonts that the theme doesn't use anymore,
  names of workspaces, notes in photos and your user name in paths are left out. A theme that you add gets
  its own folder, and its colors and layout are on at once. Pictures, styles, fonts and commands wait until you allow them in a
  pop-up that lists them, and the shell asks again when the files change. If it has a layout of its own for the bars, you choose whether you want it.
  When you add a newer version of a theme that you have already, you can update it and keep what you changed in it. Styles of themes can't use the web or files outside their folder.
- **Folders from others**: put them in the place of `~/.config/ags-shell` while the shell is stopped. Looks and layout are used
  right away. What could do harm waits in Customize > System until you allow it: another web search, shortcuts, the styles
  of a theme, the power button and lid, less locking, other ways to unlock, fan settings,
  and links to other places on your PC. Until then your own values stay. For shortcuts it lists each one, and which of yours would lose its keys. Custom CSS is off while the shell asks you something, so that it can't hide or fake the question. The same goes for the Web tab while it shows a site that isn't one of your chatbots. This doesn't protect from
  programs that already run as you, because those can change the shell itself.
- **Editing files by hand**: the shell only reads its files at the start. Run `ags quit` before you edit one,
  or the running shell overwrites your change. When it can't read a file, it uses the last version that worked. When only some
  values are wrong, it leaves those out and uses the rest, and numbers that are too big or small become the nearest one that works.
  Either way it tells you, and keeps your version next to it as `settings.json.broken`, for example.
- **Dotfiles**: if `~/.config/ags-shell` or a file in it is a link to your own dotfiles, allow it once in Customize > System.
  Links into the Nix store work without asking.

## I want to change ...

| ... | Look in |
| --- | --- |
| an item in the bar | `bar/items/` |
| Wi-Fi, Bluetooth, sound, calendar or the buttons in the sidebar | `sidebar/`, one folder for each |
| the login screen | `windows/lock/login/`, and `system/login/` for how it is started |
| the lock screen, overview, notifications, AI chat, power menu ... | `windows/`, one folder for each |
| colors, sizes and shapes | `styles/`, in the same folders |
| a ready-made theme | `assets/themes/`, one folder for each |
| a page of the Customize window | `windows/settings/pages/` |
| the default of an option | `shared/settings/options.ts` |
| how something works behind the scenes (network, battery, theme ...) | `shared/services/` |
| what `ags request ...` can do | `commands/` |
| what the volume and brightness keys run, layer rules | `system/hyprland/shell.lua` |
| what is installed on which distribution | `install.sh`, and `system/install/` for the packages |

`bar/`, `sidebar/` and `windows/` only use their own files and `shared/`, so changing one doesn't break another.

- [docs/architecture.md](docs/architecture.md): how the parts work together
- [docs/adding-features.md](docs/adding-features.md): add a bar item, a sidebar part, a window, an option or a command
- [docs/styling.md](docs/styling.md): change the look
- [docs/css.md](docs/css.md): every class and color
- [docs/testing.md](docs/testing.md): test the whole shell in a fake PC
- [docs/checklist.md](docs/checklist.md): everything that has to be checked, by the tests and by hand

## Credits

The pictures of the Forest and Panda themes are made from photos of other people. These want to be named, and the themes cut and
recolor their photos:

- Panda: [A Happy Panda](https://commons.wikimedia.org/wiki/File:A_Happy_Panda.jpg) by Ashley98lee,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The bamboo is made from
  [Bamboo](https://openclipart.org/171673/bamboo) by cyberscooty, and the small panda is
  [Cartoon Panda And Bamboo](https://openclipart.org/263871/cartoon-panda-and-bamboo) by GDJ, both in the public domain
- Forest: [Bleeding Fairy Helmet](https://commons.wikimedia.org/wiki/File:Bleeding_Fairy_Helmet_-_Flickr_-_treegrow.jpg) by Katja
  Schulz, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), and
  [Group of Mycena inclinata fungi](https://commons.wikimedia.org/wiki/File:Group_of_Mycena_inclinata_fungi.jpg) by Albarubescens,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

All others are CC0. Everybody is listed in [`assets/themes/forest/attribution.txt`](assets/themes/forest/attribution.txt) and
[`assets/themes/panda/attribution.txt`](assets/themes/panda/attribution.txt).
