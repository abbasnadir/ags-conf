# What has to be checked

- [By the tests](#by-the-tests)
- [Needs more tests](#needs-more-tests)
- [By hand](#by-hand)

The first list is checked by `tests/run.sh`, see [testing.md](testing.md). The last one needs a person, because a fake PC
can't tell whether something looks right, and has no real hardware. Go through what your change could have touched, and
through all of it before a new version.

## By the tests

The name in front runs only that part: `tests/run.sh bar`.

### The bars and what opens from them

- `start`: the shell starts, with a bar and all popups
- `bar`: every item in every look, workspaces (names, icons, colors, magic ones, more than fit), tray, volume display, power
  menu, list of shortcuts, screen corners, refresh rate
- `overview`: finds apps, windows, commands and the web, calculates, finds what was copied, keyboard and mouse, turned and
  scaled screens
- `notifications`: shown, closed in time, buttons, do not disturb, five at once, at every edge
- `media`: which player is shown, its controls, waves, a player that goes away
- `wallpaper`: finds, shows and changes pictures, follows renamed and deleted ones

### Sidebar

- `sidebar`: main page, sound, temperatures, fans, GPU, calendar
- `network`: finding and joining every kind of network, mistakes, saved ones, fixed addresses, VPN, sign-in pages
- `bluetooth`: connecting, pairing with codes and PINs, and what goes wrong
- `tasks`: dates and times, repeating ones, reminders

### Customize

- `customize`: every screen opens, nothing is cut off, search
- `customize-bar`, `customize-sidebar`, `customize-theme`, `customize-windows`, `customize-others`: every control on every screen
- `settings`: every option refuses wrong values, is saved, has a backup, and asks when it could do harm
- `shortcuts`: reading `hyprland.lua`, changing, adding, recording, sharing, conflicts
- `power`: sleep, restart, buttons and lid, idle times, night light, Gaming and Battery mode
- `check`: what came from somebody else waits for an answer

### Look

- `look`: saving, undoing, dark and light, colors, pictures, fonts, live values
- `themes`: saving, changing, copying, sharing, updating and deleting, and all ready-made ones
- `styles`: the CSS editor, its hints, files from the web, pointing at parts
- `css`: what a style may do and what not
- `files`: saving, damaged files, links, sizes of pictures, copies without notes

### Lock screen and login

- `lock`: every option, locking before sleep, crashes, previews, new screens, installing the login screen
- `login`: who and which desktop, wrong passwords, more questions, what happens when it breaks

### AI

- `ai`: answers of all services, keys, chats, Markdown, moving the window
- `ai-web`: addresses, permissions, downloads, list of chatbots

### The rest

- `commands`: everything that `ags request` can do
- `text`: small helpers for text, colors, keys and files
- `install`: the installer on every distribution, and every function in it
- `other-pc`: a PC without battery, Wi-Fi, Bluetooth and most programs
- `details`: rare cases of all parts

## Needs more tests

These run in the tests, but not everything that can happen in them does. The ones where a mistake would hurt most come first.
`not-tested.txt` has the exact lines, see [testing.md](testing.md#what-you-get).

- [ ] **Loading and saving settings**: values from before that don't fit anymore, a folder that can't be written, and links.
  `ownStartValue`, `finishLoading` and `save` in `store.ts`, `removeLink` and `writeShared` in `shared-folder.ts`
- [ ] **Lock screen after trouble**: a preview that ends while it locks, one left over from before, no answer from the system.
  `endPreview`, `endLeftovers`, `startHyprlock` and `lookAfter` in `windows/lock/run.ts`, `endSession` in `logind.ts`
- [ ] **Login screen**: no users, no desktops, several of both, and a desktop that doesn't start. `showLogin`, `enter` and `start` in
  `login.ts`, `readDesktop` in `desktops.ts`, `writeLook` in `login-look.ts`
- [ ] **Themes when something fails**: a full disk, no trash, a link, a file that is too big. `makeFolder`, `toTrash` and `rootOf` in
  `theme-storage.ts`, `exportTheme`, `withYours` and `updateFromReady` in `theme-sharing.ts`, `write` and `copyStyle` in `theme-files.ts`
- [ ] **Screens with HDR, 10 bit or a changing refresh rate**: `setRefresh` in `hyprland.ts`
- [ ] **AI when the connection breaks** in the middle of an answer, or the keyring is missing: `streamChat` and `buildRequest` in
  `stream.ts`, `send` in `conversation.ts`, `KeyEntry` in `SettingsPage.tsx`
- [ ] **Unusual pictures**: `cleanJpeg`, `cleanWebp` and `turnOf` in `clean-picture.ts`, `jxlSize` in `picture-size.ts`
- [ ] **CSS with mistakes**: `replaceVars` in `stylesheet.ts`, `withoutFonts` in `own-css.ts`, `load` and `checkContent` in `web-files.ts`
- [ ] **Devices**: `deviceIcon` for every kind in `BluetoothPage.tsx`, `refresh` in `connections.ts`, `syncButtons` in `buttons.ts`, and
  `Hardware` in `Hardware.tsx` without fans or with many
- [ ] **Mouse and keys**: `keyRecorder` in `KeyRecorder.tsx`, `findOnScreen` in `Finder.tsx`, `isAt` in `look-at.ts`, `attachResize` in
  `AiPanel.tsx`, `Decor` in `bar/Decor.tsx`, `ensureMenu` in `Tray.tsx`
- [ ] **Searching**: `score` and `openEntry` in `search.ts` of Customize, `clipboardResults` in the one of the overview, `merge` in
  `Shortcuts.tsx`
- [ ] **Scripts that nothing measures yet**: `before.lua` and `shell.lua` in `system/hyprland/`, `system/login/start.sh`

## By hand

### Look and feel

- [ ] Every ready-made theme, dark and light: text is easy to read everywhere
- [ ] Animations are smooth, and nothing jumps when a popup opens or closes
- [ ] Pictures next to the bars are in the right place, and move with the mouse
- [ ] Blur is only behind what is solid, and not around it
- [ ] Each page of Customize is easy to understand for somebody who sees it for the first time

### Screens

- [ ] Two screens of different sizes, one of them turned, one of them scaled
- [ ] Unplug a screen while a popup, the lock screen or the AI chat is on it, and plug it in again
- [ ] A very small one (1280 x 720) and a very wide one: nothing is cut off
- [ ] Touch screen and touchpad gestures

### Keyboard

- [ ] Everything can be reached without a mouse: Tab, arrows, Enter, Escape
- [ ] A layout that isn't English, also for the password on the lock and login screen
- [ ] Caps Lock is shown on the login screen
- [ ] Volume, brightness and media keys, also while it is locked

### Real hardware

- [ ] Laptop: close and open the lid with and without another screen, pull the plug, let the battery run low
- [ ] Sleep and hibernate for some minutes: it is locked when it wakes up, and Wi-Fi and Bluetooth come back
- [ ] Wi-Fi at home, in a hotel (sign-in page), at a school or company, and a hidden one
- [ ] Bluetooth headphones, a keyboard that wants a code, and a phone
- [ ] Headphones in and out: sound goes to the right place, and the slider follows
- [ ] Fans, temperatures and GPU switching on an Intel, an AMD and an NVIDIA PC
- [ ] Waves move with the music and need little CPU

### Lock and login screen

Have a way out first, see [If the lock screen crashes](troubleshooting.md#if-the-lock-screen-crashes).

- [ ] Wrong password, right password, and fingerprint
- [ ] `ags quit` while it is locked: it stays locked
- [ ] Music and buttons on it can be used, and nothing private is shown
- [ ] Switch session to another user, and back
- [ ] The login screen after a restart: log in, start another desktop, shut down
- [ ] Turn it off again: the old login is back after a restart

### Installing

- [ ] `install.sh` on a fresh Arch, Fedora, openSUSE Tumbleweed, Debian or Ubuntu, in a virtual machine
- [ ] `install.sh` again: it says that nothing is missing
- [ ] The NixOS module builds
- [ ] An update over an older version keeps all settings, themes and shortcuts
- [ ] Start without `~/.config/ags-shell`: the first start looks right and asks nothing

### Other programs

- [ ] GTK apps, kitty and Hyprland follow the colors and fonts
- [ ] Screenshots of a region, of a screen, and of a video that plays
- [ ] The tray with Discord, Steam, or another program that you use
- [ ] Notifications with pictures and answers, from a browser and a chat program
- [ ] Each AI service with a real key, and a login in the Web tab that is still there after a restart
- [ ] A theme file from one PC to another, with fonts and pictures

### Over time

- [ ] After a day, the shell doesn't need more memory than in the morning (`ps -C gjs -o rss,etime,args`)
- [ ] `~/.cache/ags-shell/ags.log` has no new kinds of errors
- [ ] While nothing happens, it needs almost no CPU
