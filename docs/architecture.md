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
| `system/` | Files for Hyprland and udev, and the script that runs the shell |
| `scripts/` | Tools for working on the shell. It doesn't need them to run |

Inside `shared/`:

| Folder | What is in it |
| --- | --- |
| `services/devices/` | The PC: network, Bluetooth, sound, battery, brightness, fans, sensors, GPU, power profile |
| `services/desktop/` | The desktop: workspaces, shortcuts, notifications, media players, tasks, screenshots, AI |
| `services/look/` | Colors, theme, wallpaper, custom CSS |
| `services/power/` | Sleep and restart, power button and lid, idle, keep awake, Gaming and Battery mode, night light |
| `services/popups.ts` | Opens and closes popups by name |
| `services/windows.ts` | Opens the lock screen and the AI chat, for code that may not import them |
| `ui/` | Building blocks: icon, popup frame, player, notification |
| `settings/` | The saved options (`options.ts`) and what belongs to them |
| `lib/` | Small helpers: files, commands, colors, Hyprland |

## Where does something go?

1. Used in **one** place: next to the code that uses it.
2. Used in **two or more** places: in `shared/`.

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

Don't rename the text in quotes: everybody who changed that option would lose their value.

Options that several places show or change get one function that all of them use, such as `usedWorkspaces()` in
`shared/services/desktop/workspaces.ts`, or `batteryColor` in `shared/services/devices/battery.ts`.

Shortcuts work the same way: `shared/services/desktop/shortcuts.ts` has one list of all of them, and the Customize
pages and the list of shortcuts read and change them only with `keysOf()` and `setKeys()`. They are saved in
`settings.json`, and the files that Hyprland loads are written from that.

Backgrounds are described in `shared/settings/surfaces.ts` and turned into styles in
`shared/services/look/surface-css.ts`. Their rows are always the same, `<SurfaceRows id="sidebar" />` puts them on a screen.

## The Customize window

Pages are grouped by where things are, not by kind of option: **Personalization** is for the whole shell, **Bar**, **Sidebar**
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

## Animations

Write `transitionDuration={animated(180)}` instead of a number (`$dur` in `styles/`), so it follows the speed in Customize.
Animations of Hyprland are in `shared/services/look/hyprland-animations.ts`.

## Things to know

- Some very large components are still one piece, because their parts share a lot of state:
  `windows/ai/AiPanel.tsx` (moving and resizing) and `windows/overview/workspace-preview.ts` (dragging windows).
- `windows/lock/LockWindow.tsx` is the lock screen, the login screen and the preview. They only differ in the `Door` they
  get, which says who checks the password: PAM (`password.ts`), greetd (`login/`) or nobody (`preview.tsx`).
- The login screen runs as another user, before anybody is logged in. It has no access to your files, so
  `shared/services/look/login-look.ts` gives it a copy of what it needs. Never put anything private in there. An installed
  one keeps its old code until `system/login/setup.sh install` runs again.
- `windows/lock/` protects the PC. Test changes to it with a way out at hand, see "If the lock screen crashes" in
  [troubleshooting.md](troubleshooting.md).

## Trying a change

```sh
ags quit; setsid -f ~/.config/ags/system/run.sh     # restart
tail -f ~/.local/state/ags-shell/ags.log            # errors
npx -p typescript@5 tsc --noEmit --skipLibCheck -p . | grep -v /usr/share/ags   # check the types
```

`AGS_SHELL_SAFE=1 system/run.sh` leaves fans, power profile, refresh rate, brightness and GPU mode alone.
