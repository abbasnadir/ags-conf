# How the shell is built

`app.tsx` starts everything: first the services, then the windows. It holds no logic of its own.
`login.tsx` starts the login screen, which is a program of its own.

## Folders

| Folder | What is in it |
| --- | --- |
| `bar/` | The bars. One file or folder in `items/` for each item: clock, workspaces, media, tray, status ... |
| `sidebar/` | The sidebar. One folder for each part: `wifi`, `bluetooth`, `audio`, `performance`, `calendar` ... |
| `windows/` | Every other window: `overview`, `media`, `notifications`, `osd`, `lock`, `session`, `wallpaper`, `ai`, `settings`, `shortcuts`, `corners` |
| `shared/` | Everything that is used in more than one place |
| `styles/` | The look, in the same folders as the code. See [styling.md](styling.md) |
| `commands/` | Answers `ags request ...` |
| `system/` | What works outside of the shell, and `run.sh`, which starts it |
| `tests/` | Tests of everything in a fake PC, see [testing.md](testing.md) |
| `assets/themes/` | The ready-made themes. One folder for each, with its colors, wallpapers, style and pictures |

Inside `shared/`:

| Folder | What is in it |
| --- | --- |
| `services/devices/` | The PC: network, Bluetooth, sound, battery, brightness, fans, sensors, GPU, power profile |
| `services/desktop/` | The desktop: workspaces, notifications, media players, tasks, screenshots. `shortcuts/` and `ai/` have their own folder |
| `services/look/` | The colors (`palette.ts`), the wallpaper, pictures, and `theme.ts`, which puts everything together |
| `services/look/themes/` | Themes: which one is in use, what it says, saving, sharing |
| `services/look/css/` | Everything that becomes CSS: the styles of the user, live values, and the options for backgrounds, items, the battery and the lock screen |
| `services/look/fonts/` | Fonts of the shell and of other programs |
| `services/power/` | Sleep and restart, power button and lid, idle, keep awake, Gaming and Battery mode, night light |
| `services/popups.ts` | Opens and closes popups by name |
| `services/windows.ts` | Opens the lock screen and the AI chat, for code that may not import them |
| `ui/` | Building blocks: icon, popup frame, player, notification |
| `settings/` | The saved options (`options.ts`) and what belongs to them |
| `lib/` | Small helpers: commands, colors, keys, Hyprland |
| `lib/files/` | Reading and writing the files of the shell, and what the user allowed |
| `lib/css/` | Checks CSS, and downloads what it wants from the web |
| `lib/pictures/` | Checks, measures, scales and copies pictures |

Inside `system/`:

| Folder | What is in it |
| --- | --- |
| `hyprland/` | What Hyprland loads: `before.lua` and `shell.lua` |
| `install/` | What `install.sh` uses, see [Installing](#installing) |
| `login/` | Starts and installs the login screen |
| `udev/` | The rule for the fans |

## Where does something go?

1. Used in **one** place: next to the code that uses it.
2. Used in **two or more** places: in `shared/`.
3. A service is always in `shared/services/`, and a check that keeps the PC safe in `shared/lib/`, also with one user.

Look for a helper in `shared/lib/util.ts` before you write one, and for a button or row in `windows/settings/rows/`.

`bar/`, `sidebar/` and `windows/` import from `shared/`, but never from each other, and `shared/` never imports
from them. So a change in the sidebar can't break the bar, and any folder can be taken out without looking through the rest.

The lock screen and the AI chat are opened from everywhere. They register themselves in
`shared/services/windows.ts` at startup, and the others call `lock()` or `toggleAi()` from there.

## Services and widgets

A **service** knows something or does something, and has no widgets. A **widget** shows it. For the sound volume:

- `shared/services/devices/audio.ts` has `speakerVolume`, `speakerIcon` and `toggleMute()`.
- `bar/items/status/`, `sidebar/sliders/` and `windows/osd/` show it.

State is an `Accessor` from gnim. In a widget, pass it as it is (`label={uptime}`) or change it on the way
(`label={uptime((u) => "Up " + u)}`), and the widget follows it. `state.peek()` reads it once.

Values that have to be looked up again and again, such as temperatures and the uptime, use `whileOpen("sidebar", ...)`
and only update while that popup is open. Showing one somewhere else means changing that too.

## Options

Each option is one line in `shared/settings/options.ts`, with its name in `settings.json` and its default. Use it like
any state: `settings.bar.height.get` in a widget, `.peek()` to read it once, `.set(value)` to change and save it.

### Options of a theme

Every option that belongs to the look is in one of the groups in `shared/settings/scopes.ts`, and each group either differs in every theme or is the
same in all of them. The user can move them. For an option of a theme, the first of these that says something counts:

1. what the user changed in the theme in use and didn't save yet, `theme.unsaved` in `settings.json`
2. the theme: what the user saved in it, then what came with it
3. the value for all themes in `settings.json`, then the default

`shared/services/look/themes/theme-in-use.ts` puts these layers over the options, so `.get`, `.peek()` and `.set()` work the same for all of them, and picking a
theme copies nothing. `.set()` only changes the first layer, `saveChanges()` in `theme-files.ts` moves it into the theme. `active-theme.ts` says which theme is in use and what a theme says
about the options. Changes that the shell makes by itself go into `quietly()`, so that "Undo" only takes back what the user did. The theme "From wallpaper" has
no folder: a new wallpaper is a value for all themes there, and everything else can only be saved as a new theme. `wallpaper.cameByItself` is the last picture that nobody picked, so
it never counts as a change. In `bar.items` and
`workspaces`, only some fields belong to the theme, see `FIELDS`. A new option for the look needs a place in a group, or it is the same in all themes. Options in `ask.ts` can never be in one.

### Files

Three folders have one job each, so that deleting the first one resets the shell without losing anything else:
`CONFIG_DIR` (`~/.config/ags-shell`) is for configuration, `STATE_DIR` (`~/.local/state/ags-shell`) for what belongs to the user,
such as chats, tasks and own styles, and `CACHE_DIR` (`~/.cache/ags-shell`) for everything that can be made again. `ownFile()` in `store.ts`
keeps something in the second one, and `optIn("shortcuts.json")` an option that isn't part of how the shell looks. Read and write its
files with `shared/lib/files/own-file.ts`, which keeps the last version that works and tells about mistakes from editing by hand.

People copy the first one from anybody. An option that could do harm, because it sends something to a website or turns off or
unlocks the PC, needs a line in `shared/settings/ask.ts`. Values that you set yourself are remembered in `shared/lib/files/allowed.ts`,
and any other value waits for an answer. Name the option for the user in `windows/settings/pages/system/ToCheck.tsx`.

An option with a picture uses the check `picture` from `shared/lib/pictures/pictures.ts`, which finds its copy on another PC. Add it to
`shared/services/look/pictures.ts`, which makes the copies, and to `PATHS` in `store.ts`.

Read and write files in `~/.config/ags-shell` only with `shared/lib/files/shared-folder.ts`, which doesn't follow links. A widget that
asks whether something is safe gets `$={question}` from `shared/lib/questions.ts`, so that custom CSS can't hide it. Its font is the
installed one for `sans-serif`, and `isNewFont()` in `fonts.ts` keeps fonts of themes from taking its name.

Custom CSS has two ways in: `safe-css.ts` for styles of themes, which takes out every way to name a file outside of the theme, and `own-css.ts` for
the user's styles for all themes, which allows everything but only finds out what they want from the web. `web-files.ts` downloads that, and
may only be called for addresses that the user said yes to. Both end with a check that doesn't depend on reading quotes and comments like
GTK does, and `gtkProblem()` looks at what GTK understood. A pattern (regex) for text from a style may not try the same letters in two
ways inside of a repeat, or an unfinished style freezes the shell. Never load a style several times without a pause: text is pasted in
hundreds of pieces, and GTK keeps the memory of every style that was never drawn. `atOnce()` in `custom-css.ts` makes one reload out of
several changes.

Themes of the user are folders in `~/.config/ags-shell/themes`, and what they saved in a ready-made one is a folder in `changes` next to it, laid out the same way. `theme-folders.ts` in `shared/services/look/` says what can be in
there and keeps the checksum of what was allowed, `theme-storage.ts` makes and deletes the folders, `theme-files.ts` saves and copies themes, and `theme-sharing.ts` makes one file for others, adds it and updates. Change their files only with
`changeTheme()`, or `changeStyles()` for CSS, which renew the checksum, or the shell asks the user about their own change. A look only gets to paths
through `folderLook()` in `active-theme.ts`, and the styles go through `safe-css.ts`, which only takes pictures of the same folder.
Fonts of themes aren't installed: `theme-fonts.ts` finds them for the lock screen, the login screen and new themes.
An option with a picture also needs a place in `withPictures()`. Pictures that are only in the CSS of a theme are changed with `theme.swapped`, see `css-pictures.ts`. A theme from somebody else has `original` in its `theme.json`, with the values and the checksums of the files that
came with it. `updateShared()` finds out from that what the user changed. A theme that was made of a ready-made one has the same with `from`, and
`updateFromReady()` brings it up to date after the shell got a newer version of that one.

Styles can use live values, such as `var(--battery)`. `shared/services/look/css/live-values.ts` has them: only the ones that a style uses are read, and
`giveLive()` lets GTK fill them in for the bars, the sidebar and the lock screen, while they can be seen. GTK goes through everything inside at every
change. A live value has a secret ending inside of GTK, so that one style can't change it for the others. `checkLive()` leaves out lines
that could divide by 0, because GTK crashes when it turns something without an end. A new value needs a line in `LIVE` and in `docs/css.md`.
What the checks miss is caught by `system/run.sh`, which writes down the time of each crash: after three within an hour, custom CSS is off.

hyprlock draws the clock of the lock screen, and CSS can't reach it. As soon as a style names a part of it, `windows/lock/config.ts` leaves room and
`windows/lock/LockClock.tsx` draws it.

Each option checks what it gets, also from themes. Text, numbers and switches are checked by the type of their default. For anything else, give `opt()` a check as its last
argument: `oneOf("left", "right")` and others from `shared/lib/check.ts`, or a shape in `shared/settings/schema.ts`.

**Never save a command, or anything that ends up in one, as an option.** Commands that the user types go into
`shared/settings/commands.ts` with `commandOption()`, and `settings.json` at most says which one is used.

Don't rename the text in quotes: everybody who changed that option would lose their value.

Options that several places show or change get one function that all of them use, such as `usedWorkspaces()` in
`shared/services/desktop/workspaces.ts`, or `batteryColor` in `shared/services/devices/battery.ts`.

Shortcuts work the same way: `shared/services/desktop/shortcuts/shortcuts.ts` has one list of all of them, and the Customize
pages and the list of shortcuts read and change them only with `keysOf()` and `setKeys()`. They are saved in
`shortcuts.json`, those for own commands in `commands.json` next to the chats, and `hyprland-file.ts` compiles them into the one file that Hyprland loads. It is a table of data, and
`system/hyprland/before.lua` and `system/hyprland/shell.lua` read it without giving it anything to call. A new kind of shortcut needs an
entry in `KINDS` in both `hyprland-file.ts` and `system/hyprland/shell.lua`.

`shared-shortcuts.ts` next to it shares a copy of them in `~/.config/ags-shell/shortcuts.json`. `allowed.json` has what this PC
wrote there last, so a file from somebody else is recognized: it is never overwritten or used without asking.

Backgrounds are described in `shared/settings/surfaces.ts` and turned into styles in
`shared/services/look/css/surface-css.ts`. Their rows are always the same, `<SurfaceRows id="sidebar" />` puts them on a screen.

## The Customize window

`ChangesBar.tsx` above the pages says which theme is changed, and has "Undo", "Discard" and "Save". A section with options of a theme gets a
`<ScopeButton id="..." />` with the name of their group.

Pages are grouped by where things are, not by kind of option: **Themes** is for the whole shell, **Bar**, **Sidebar**
and **Windows** have a screen for each of their parts. A screen has everything about its part: content, colors, background and
shape. Something that belongs to two parts gets one screen, and a `LinkRow` on the other one.

`windows/settings/nav.ts` knows which page is open. `goTo("bar/clock")` opens the clock on the Bar page, and
`ags request settings bar/clock` does the same. `goOn()` is for links on a screen, so that Back returns to it.
`PAGES` in `Settings.tsx` lists the pages and the names of their screens.

The window starts with `pages/HomePage.tsx`, and later opens where it was left. The home page has one tile per page and
nothing else, to keep it simple; a new page needs one in `TILES`. `Sketch.tsx` draws the small screens from boxes.

The search (`search.ts`) reads the labels of all pages and screens, so new rows are found without doing anything. Screens
are built for a moment to read them.

## Other PCs

Nothing in the code may belong to a single PC or distribution:

- Folders come from `shared/lib/util.ts` (`CONFIG_DIR`, `DATA_DIRS`, `PICTURES` ...), and `SRC` is the folder of the shell.
- Programs go through `runTool()`, which picks one that is installed.
- Hardware is detected in `shared/services/devices/`, and its options are hidden without it.
- Keys that only some keyboards have get no default.
- Don't ask how many there are of something, such as workspaces or screens. Count them.

## Installing

`install.sh` has the questions and the order. What it needs to know is in `system/install/`:

| File | What is in it |
| --- | --- |
| `packages.sh` | A table with the name of each package in each distribution, and the commands of the package managers |
| `build.sh` | What distributions don't have, with a fixed version and a checksum: AGS, Astal, Dart Sass, matugen, fonts |
| `hyprland.sh` | The lines in `hyprland.lua` |
| `nixos.nix` | The same for NixOS, which installs from its own config |

It looks for commands and libraries, not for packages, so it doesn't matter where they came from. A package that a
repository doesn't have is left out, and the next program for that job is taken.

- **A new program**: a line in the table, and `need` or `job` in `decide()`. Also add it to `nixos.nix`.
- **A new distribution**: a column in the table, and its commands in the functions below it.
- **A newer AGS or Astal**: change version and checksum in `build.sh` and in `nixos.nix`.
- **Trying it**: in a container, as root with `AGS_INSTALL_AS_ROOT=1 ./install.sh --yes`.

## Animations

Write `transitionDuration={animated(180)}` instead of a number (`$dur` in `styles/`), so it follows the speed in Customize.
Animations of Hyprland are in `shared/services/look/hyprland-animations.ts`.

## Things to know

- Some very large components are still one piece, because their parts share a lot of state:
  `windows/ai/AiPanel.tsx` (moving and resizing) and `windows/overview/workspace-preview.ts` (dragging windows).
- `hyprlock` locks the screen, and `canLock` in `shared/services/power/can-lock.ts` says whether it is installed. Without it
  locking is off: hide what locks, and never pretend that it did. `windows/lock/config.ts` writes its config each time from
  the options, and `run.ts` starts it, and starts it again after a crash with a simpler config. It keeps running without the
  shell. **Text in that config can run commands**, so everything that isn't fixed goes through `plain()` or into a file.
- hyprlock can't show that something is under the mouse or was clicked, so `windows/lock/LockBar.tsx` draws all buttons above
  it. The rule `ags-lock` in `system/hyprland/shell.lua` allows that for this one window. **It can be clicked by anybody who walks
  by**, so it may only have what is fine without a password, and must never take the keyboard.
- `windows/lock/login/` is the login screen, which the shell draws itself. A new option for the look has to be added in
  `windows/lock/config.ts` and there in `LoginWindow.tsx`.
- The login screen runs as another user, before anybody is logged in. It has no access to your files, so
  `shared/services/look/login-look.ts` gives it a copy of what it needs. Never put anything private in there. An installed
  one keeps its old code until `system/login/setup.sh install` runs again.
- `windows/lock/` protects the PC. Test changes to it with a way out at hand, see "If the lock screen crashes" in
  [troubleshooting.md](troubleshooting.md).

## Trying a change

```sh
ags quit; setsid -f ~/.config/ags/system/run.sh     # restart
tail -f ~/.cache/ags-shell/ags.log            # errors
npx -p typescript@5 tsc --noEmit --skipLibCheck -p . | grep -v /usr/share/ags   # check the types
```

`AGS_SHELL_SAFE=1 system/run.sh` leaves fans, power profile, refresh rate, brightness, GPU mode and the login screen alone.
