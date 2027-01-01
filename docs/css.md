# Custom CSS

Customize > Themes changes the look of any part of the shell with CSS. Each style is a file, so you can also edit
them in your own editor. Changes show up at once, without a restart. A style belongs to all themes or to one theme:

| | For all themes | For one theme |
| --- | --- | --- |
| Folder | `~/.local/state/ags-shell/css` | `~/.config/ags-shell/themes/<theme>`, or `changes/<theme>` for ready-made ones |
| When it is on | With every theme | While you use the theme |
| Who has it | Only you | Everybody who gets the theme with everything in it |
| Pictures | From anywhere, also the web | From the folder `pictures` of the theme |
| `@import`, `@font-face`, the web, `\` | Yes | No |

**Styles of a theme.** Click the pencil of a theme to see its CSS, pictures and fonts. You can add styles to ready-made themes too, and "Make my own version" on their
main style makes a version of your own that is used instead. The files of the shell stay as they are, so deleting your version or "Reset to original" brings them back.
Your styles for a ready-made theme can use its pictures, such as `url("../pictures/moss-top.png")`. A theme without a main style gets one with "Add a main style".

**Ready-made themes have nothing that yours can't have.** Each is a folder in [`assets/themes`](../assets/themes) with one `theme.json`, one `style.css` and its pictures, and there is
no other CSS for them. Most of what Forest and Panda do is in their pictures, which were cut out with a picture editor, and in the parts [next to the bars](#next-to-the-bars), which are there for every style.
A copy of a ready-made theme can be updated when that one has changed, and keeps what you changed in it.
The main style (`style.css`) is what a theme is built on, and the options in Customize win over it. The other ones (`css/`) win over
both, the lower ones last, and styles for all themes win over everything.

The copy button of a style puts it into another theme or into the styles for all themes, together with its pictures and fonts.
When you save the current look as a theme, it gets the styles of the theme that you use now. "Save your CSS for all themes too" adds the others.

A theme can't bring a font with the name of one that is installed or of a standard one such as `sans-serif`. Then the installed one is used.

When another program changes a file of a theme, its CSS is off until you use the theme again and allow it. Changes in the editor don't need that.

A rule is a selector and the things to change:

```
#item-clock .clock-time {
    color: var(--primary);
    font-size: 18px;
}
```

- `.name` picks everything with that class, `#name` one single widget, `button` a type of widget.
- `.a .b` is a `.b` somewhere inside an `.a`. `.a.b` has both classes.
- When two rules set the same thing, the more specific selector wins. With equally specific ones, the
  later style wins. Styles always win over the ones of the shell, and `!important` doesn't exist.
- A state such as `:hover` goes right after the name, without a space: `.clock:hover`. With a space it's for everything inside.
- If a style makes the shell unusable: `ags request css off`, fix it, then `ags request css on`. If the shell stops
  twice right after loading your styles, or three times within an hour, they are switched off at the next start.

**Finding a name.** "Inspect CSS", in the editor or under "Tools for CSS" on the page, puts a line around what is under the mouse, and a card
shows its name, its CSS and the rule each value comes from. Clicks still work, so you can open a popup and look inside. A right click
holds the part: choose one of its names, and the editor starts a rule for it.

This is GTK CSS, not the CSS of browsers. There is no `display`, `position`, `width`, `height`, `float`
or `z-index`, and no nesting. Use `min-width`, `min-height`, `margin` and `padding` for sizes.

**Styles for all themes** can load pictures, fonts (`@font-face`) and other styles (`@import`), from this PC or the web. A short path starts at
the folder of the style: `url("picture.png")`, `url("~/Pictures/picture.png")`. The name in `font-family` has to be the one
that the font itself has.

What is on the web is never loaded by itself. A pop-up lists every address first, and nothing is downloaded before you say yes.
It asks again when a downloaded style wants more, or when a website sends the shell to another one. The files are then kept
in `~/.local/state/ags-shell/css-web`, so the shell doesn't need the web for them anymore. The editor lists them below the
style, to download them again or delete them. After you change an address, the old file is under "Files that you no longer use" until
you delete it or the shell starts again. Pictures and fonts can have 30 MB, and styles 5 MB.

**Styles of a theme** may come from somebody else, so they can only use pictures of their theme: `url("pictures/moss.png")` in the main style and
`url("../pictures/moss.png")` in the others. Everything else in `url()`, `@import`, `@font-face` and `\` are left out in every spelling. They can use the fonts in
the folder `fonts` of the theme by their name. A picture can also be written into the style itself, as `url("data:image/png;base64,...")`,
in PNG, JPEG, GIF or WebP. A `@define-color` can't be made of other `@colors`. What would freeze or crash GTK isn't used at all: sizes
over 10000 pixels, text over 1000, blur and shadows over 500, more than 300 KB without the pictures.

No style is used that has more than 100 brackets inside of each other or a selector of more than 5000 letters, because GTK would crash. It also
crashes when something turns too far, so a style can't turn anything by more than a million degrees, which is what dividing by 0 leads to, or have
numbers over 10 in `cubic-bezier()`. A style of a theme can only use variables of the shell and its own ones, not those of other styles.

**What GTK says nothing about.** Mistakes that it understands are shown above the editor with their line. It is silent about some others,
so the editor has hints for them: names that aren't in the list, a state without a name before it, `@keyframes` and `@colors` that
don't exist, a `border` without a kind of line, `“curly quotes”`, `//`, a `/*` that is never closed, and names of web pages such as `div`.
Two colons as in `.clock::hover` would change everything under the mouse, so the shell reads them as one.

**Times.** Times in `ms` follow "Speed of animations" in Customize, and are 0 when that is off. Times in `s` always stay as you write them.

**Speed.** A style is read once when it changes and costs nothing after that. The exceptions are endless
animations (`infinite`), which redraw all the time, and `blur()` on large areas. The editor warns about
both.

The editor shows the tables below, and adds what the stylesheet of the shell has but these tables don't.
Two things can't be changed: questions about your safety, where custom CSS is off, and the login screen.

## Bar

The bars and what's in them. Every item has a name that starts with #item-, wherever it is placed.

| Selector | What it is |
| --- | --- |
| `.bar` | Both bars |
| `.bar.top` | Top bar |
| `.bar.bottom` | Bottom bar |
| `.bar.full` | Bars with the Full width shape |
| `.bar.floating` | Bars with the Floating shape |
| `.bar.islands` | Bars with the Islands shape |
| `.bar-window` | Invisible window around a bar |
| `#bar-top-DP-1` | Top bar of one screen, here DP-1. The other one is `#bar-bottom-DP-1` |
| `.bar-group` | Pill around an item, such as the clock |
| `.bar-button` | Round button, such as the launcher |
| `.bar-button.active` | Button whose popup is open |
| `.bar-group.active` | Pill whose popup is open |
| `.launcher-button` | Launcher button |
| `#item-launcher` | Launcher button |
| `#item-workspaces` | Workspaces |
| `#item-window` | Title of the focused window |
| `#item-clock` | Clock |
| `#item-media` | Song that is playing |
| `#item-tray` | Tray icons |
| `#item-status` | Status icons |
| `#item-notifications` | Bell |
| `#item-ai` | AI chat button |
| `#item-power` | Power button |
| `.active-window` | Icon and title of the focused window |
| `.clock` | Time and date together |
| `.clock-time` | Time in the clock |
| `.clock-date` | Date in the clock |
| `.media-mini` | Pill with the song |
| `.media-mini-wrap` | Space around it |
| `.media-mini-art` | Album cover |
| `.media-mini-state` | Play icon on the cover |
| `.media-mini-title` | Song title |
| `.tray` | Pill with the tray icons |
| `.tray-item` | One tray icon |
| `.tray-toggle` | Arrow that folds the tray |
| `.indicators` | Pill with the status icons |
| `.indicator` | One status icon |
| `.indicator.accent` | Status icon that is switched on, such as the gaming mode |
| `.indicator.warn` | Status icon that warns, such as the muted microphone |
| `.battery-indicator` | Battery icon and number, `.colored` while they have the color of the charge |
| `.battery-line` | Charge line under the battery icon |
| `.bell` | Button with the bell |
| `.badge` | Number on the bell |
| `.corner-bar` | Rounded corners next to a bar. Its color fills them |
| `.corner-screen` | Rounded corners of the screen |
| `.corner` | Both kinds of corners |
| `.corner-window` | Invisible window around a corner |

## Next to the bars

Room for pictures next to a bar, such as plants that hang from it. It's empty until a style uses one of these names, and clicks go
through it. Give a part a size with min-width and min-height, and a picture with background. The Forest and Panda themes are made with them.
"Pictures" in Customize > Themes fills the same parts without any CSS, and wins over styles there, except for the ones that come after the main style.
It also lists the parts of styles. For that it reads the picture, min-width, and the left margin (at the right side the right one, as in `margin: 0 34px 0 0`) from a rule like `.decor.top .decor-left .part-1 .decor-shape`, and what happens with
`.touched` and `.over-windows`. With the first change there, the options replace what the style does with this part, with the effect that is closest to it.

Every other `url()` in the styles of a theme is listed there too, with the name that the part has in the tables here. When somebody picks another picture or deletes it, the
shell puts that into the style while it loads, and the file stays as it is. A picked one is never bigger than the one before.

| Selector | What it is |
| --- | --- |
| `.decor` | Everything next to a bar. `.decor.top` hangs below the top bar, `.decor.bottom` stands on the bottom bar |
| `.decor.full` | Next to a bar with this shape. Also `.floating` and `.islands` |
| `.decor-strip` | Strip along the bar. Windows start after it |
| `.decor-over` | Strip after that one. It lies over windows |
| `.decor-front` | Layer with all parts. A negative margin at the side of the bar brings them in front of the bar |
| `.decor-parts` | Row with all parts, inside of that layer |
| `.decor-ground` | Strip in front of the parts and the bar, such as moss that plants grow out of. A negative margin brings it over the edge of the bar |
| `.decor-left` | Six parts at the left. Also `.decor-center` and `.decor-right` |
| `.decor-part` | One part. `.part-1` to `.part-6` are the places in a row, from left to right |
| `.decor-shape` | The picture of a part |
| `.decor-drop` | A small thing at the end of a part, such as a leaf that falls |
| `.decor-part.touched` | Part under the mouse. If a style uses this, the part should move away or fade |
| `.decor-part.released` | Part that the mouse has just left, for 4 seconds, such as for swinging out |
| `.touched.from-left` | The mouse came from the left. Also `.from-right`, and both also with `.released` |
| `.decor.over-windows` | While windows are open on the workspace |
| `.decor.shaken` | For a moment after you went to another workspace |

## Workspaces in the bar

| Selector | What it is |
| --- | --- |
| `.workspaces` | All of them together |
| `.workspaces.two-rows` | When there are two rows of them |
| `.workspace` | One workspace |
| `.workspace.active` | The one you're on |
| `.workspace.occupied` | Has windows |
| `.workspace.empty` | Has no windows |
| `.workspace.special` | Magic workspace |
| `.workspace.normal` | All but the magic ones |
| `.minimap` | Small picture of a workspace |
| `.minimap-client` | One window in it |
| `.minimap-client.focused` | The focused window |
| `.minimap-client.floating` | A floating window |
| `.minimap-client.top-left` | Window in that corner. Also `.top-right`, `.bottom-left` and `.bottom-right` |
| `.workspace-number` | Number on the picture |
| `.workspace-pill` | Number of an empty workspace |
| `.workspace-pill.number` | Number when shown as numbers |
| `.workspace-dot` | Dot when shown as dots |
| `.workspace-icon` | Icon of a magic workspace |
| `.workspace-name` | Name of a magic workspace without an icon |
| `.workspace-separator` | Line before the magic workspaces |
| `.workspace-more` | Button for the ones that don't fit |
| `.workspace-menu` | Its menu |

## Popups

Every popup is a window with its own name, so #sidebar .card is a card in the sidebar only.

| Selector | What it is |
| --- | --- |
| `.popup-surface` | Background of every popup |
| `.popup-backdrop` | Area around a popup |
| `.dim-screen .popup-backdrop` | The same when the screen behind is dimmed |
| `.popup-window` | Invisible window of every popup |
| `.popup-left` | Popup at the left edge of the screen |
| `.popup-right` | Popup at the right edge of the screen |
| `.popup-title` | Title of a popup |
| `#sidebar` | Sidebar |
| `#overview` | Overview and launcher |
| `#shortcuts` | List of all shortcuts |
| `#media` | Music popup |
| `#wallpaper` | Wallpaper picker |
| `#settings` | This window |
| `#session` | Power menu |
| `#ai` | AI chat |
| `#osd` | Volume and brightness display |
| `#notification-popups` | Notifications that pop up |

## Sidebar

| Selector | What it is |
| --- | --- |
| `.sidebar` | All of it |
| `.sidebar-header` | Top row with your name and the buttons |
| `.sidebar-greeting` | Your name |
| `.sidebar-uptime` | Time since the start |
| `.tile` | Wi-Fi and Bluetooth tile |
| `.tile.wifi` | Only the Wi-Fi tile. The other one is `.tile.bluetooth` |
| `.tile.active` | Tile that is on |
| `.tile-icon` | Icon in a tile |
| `.tile-title` | Name in a tile |
| `.tile-subtitle` | Small text in a tile |
| `.tile-main` | Part of a tile that switches it on and off |
| `.tile-expand` | Arrow of a tile |
| `.tile-divider` | Line before the arrow |
| `.round-toggles` | All small round switches together |
| `.round-toggle` | Small round switch |
| `.round-toggle.active` | Round switch that is on |
| `.sliders` | Card with the volume and brightness sliders |
| `.slider-row` | One slider with its icon |
| `.slider-value` | Number next to a slider |
| `.laptop-card` | Performance card |
| `.laptop-card .card-header` | Its first row, which folds it |
| `.laptop-card .card-subtitle` | Its summary while it is folded |
| `.stats` | Temperatures and fans |
| `.stat` | One value with its name |
| `.stat-label` | Name of a value, such as CPU |
| `.stat-value` | The value |
| `.sidebar-media` | Music in the sidebar |
| `.tabs-card` | Card with notifications and calendar |
| `.tab-bar` | Row with the tabs |
| `.tab` | One tab |
| `.tab.active` | The open tab |

## Calendar and tasks

| Selector | What it is |
| --- | --- |
| `.calendar` | Calendar |
| `.calendar-header` | Row with the month and the arrows |
| `.calendar-title` | Month above it |
| `.calendar-weekday` | Names of the days |
| `.calendar-day` | One day |
| `.calendar-day.today` | Today |
| `.calendar-day.selected` | The day you clicked |
| `.calendar-day.other-month` | Days of the month before and after |
| `.calendar-pick` | A month or year to pick |
| `.calendar-pick.selected` | The one that is open |
| `.calendar-dot` | Dot on days with tasks |
| `.todo` | List of tasks |
| `.todo-item` | One task |
| `.todo-item.done` | Finished task |
| `.todo-item.overdue` | Task that is late |
| `.task-text` | Text of a task |
| `.task-due` | When it is due |
| `.task-add` | Form for a new task |
| `.task-day` | Chosen day in the form |
| `.task-time` | Field for the time |

## Wi-Fi, Bluetooth and sound

The pages in the sidebar.

| Selector | What it is |
| --- | --- |
| `.sidebar-page` | One of these pages |
| `.page-header` | Top row with the back button |
| `.page-title` | Title of the Wi-Fi, Bluetooth and sound pages |
| `.search-field` | Field for searching networks |
| `.list-item.ap` | One Wi-Fi network |
| `.list-item.device` | One Bluetooth device |
| `.list-item.endpoint` | One speaker or microphone |
| `.list-item.stream` | An app that plays sound |
| `.list-item.active` | The one that is connected or used |
| `.list-row` | Part of a row that you click |
| `.ap-password` | Password form of a network |
| `.sign-in` | Hint that the network has a sign-in page |
| `.pairing` | Question while pairing a Bluetooth device |
| `.pairing-code` | Number in it |
| `.icon-button.spinning` | Reload button while it searches |

## Notifications and volume display

| Selector | What it is |
| --- | --- |
| `.notification` | One notification |
| `.notification.popup` | Only the ones that pop up |
| `.notification.critical` | Urgent ones |
| `.notif-header` | Top row with the app, the time and the close button |
| `.notif-app` | Name of the app |
| `.notif-app-icon` | Its icon |
| `.notif-time` | Time |
| `.notif-summary` | Title |
| `.notif-body` | Text |
| `.notif-image` | Picture |
| `.notif-content` | Picture and text together |
| `.notif-actions` | Row with the buttons |
| `.notif-action` | Button |
| `.notif-close` | Close button |
| `.notif-progress` | Line that shows how long it stays |
| `.notification-popups` | All that pop up together |
| `.notification-popups-window` | Invisible window around them |
| `.osd` | Volume and brightness display |
| `.osd-icon` | Its icon |
| `.osd-level` | Its bar |
| `.osd-level.over` | The bar above 100% |
| `.osd-label` | Its number |
| `.osd-window` | Invisible window around it |

## Overview and launcher

| Selector | What it is |
| --- | --- |
| `.overview-search` | Search field |
| `.overview` | All of it |
| `.overview-search-icon` | Icon in the search field |
| `.overview-entry` | Text in it |
| `.overview-stack` | What is below the search field |
| `.overview-modes .chip` | Buttons under the search field |
| `.overview-grid` | All workspaces together |
| `.overview-workspace` | One workspace |
| `.overview-workspace.current` | The one you're on |
| `.overview-workspace.active` | Workspaces that are on any screen |
| `.overview-workspace-header` | Row above its picture |
| `.overview-workspace-title` | Its name |
| `.overview-workspace-icon` | Its icon |
| `.overview-workspace-count` | Number of windows |
| `.overview-workspace-canvas` | Its picture |
| `.overview-workspace-empty` | Number or icon in an empty one |
| `.overview-window` | One window in it |
| `.overview-window.focused` | The focused window |
| `.overview-window.floating` | A floating window |
| `.overview-window.dragging` | Window that you are dragging |
| `.overview-window-title` | Title of a window |
| `.overview-specials` | Row with the magic workspaces |
| `.overview-results-page` | Page with the search results |
| `.overview-results` | Area that scrolls the results |
| `.overview-results-list` | The list in it |
| `.overview-result` | One search result |
| `.overview-result.active` | The selected one |
| `.overview-result-icon` | Its icon |
| `.overview-result-glyph` | Round symbol of results that are not apps |
| `.overview-result-title` | Its name |
| `.overview-result-subtitle` | Its small text |
| `.overview-result-action` | What Enter does |
| `.overview-no-results` | Text when nothing was found |

## List of all shortcuts

| Selector | What it is |
| --- | --- |
| `.keys` | All of it |
| `.keys-card` | One group |
| `.keys-title` | Its title |
| `.keycap` | One key |

## Music, wallpapers and power menu

| Selector | What it is |
| --- | --- |
| `.media-popup` | Music popup |
| `.media-card` | One player, also in the sidebar |
| `.media-round` | Round player |
| `.media-waves` | Waves around its cover, drawn in the accent color |
| `.media-art` | Album cover |
| `.media-art.round` | Round album cover |
| `.media-art-placeholder` | Note when there is no cover |
| `.media-title` | Song |
| `.media-artist` | Artist |
| `.media-time` | Times next to the slider |
| `.media-play` | Play button |
| `.media-progress` | Position slider and times |
| `.media-controls` | Row of buttons |
| `.media-player` | App that is playing |
| `.media-player-name` | Its name |
| `.media-players` | Buttons to change to another player |
| `.media-app` | App to start when nothing plays |
| `.wallpaper-thumb` | One wallpaper |
| `.wallpaper-picker` | All of the wallpaper picker |
| `.wallpaper-scroll` | Area that scrolls the pictures |
| `.wallpaper-thumb.active` | The current one |
| `.wallpaper-image` | Picture of a wallpaper |
| `.wallpaper-check` | Check mark on the current one |
| `.session-button` | Button in the power menu |
| `.session` | All of the power menu |
| `.session-window` | Invisible window around it |
| `.session-button.danger` | Restart and shut down |
| `.session-title` | Its title |
| `.session-label` | Text under a button |
| `.session-hint` | Small text below the buttons |

## Lock screen

The picture and the password are `hyprlock`, and changed in Customize > Lock screen, which also has effects and curves. `hyprlock` shows
the clock too, until a style of yours has one of the clock's names. Then the shell draws it. The login screen doesn't show your styles.

| Selector | What it is |
| --- | --- |
| `.lock-clock` | Time, date and text together |
| `.lock-time` | The time |
| `.lock-date` | The date |
| `.lock-text` | Your text below it |
| `.lock-dial` | Around the time and the hands. Its size is the size of a clock with hands |
| `.lock-marks` | Behind the time and as big as the dial, for the face of a clock |
| `.lock-hour` | Hour hand. You can't see the hands until you give them a size and a color |
| `.lock-minute` | Minute hand |
| `.lock-second` | Second hand |
| `.lock-cap` | On top of the hands, in the middle |
| `.lock-clock-window` | Invisible window around the clock |
| `.lock-status` | Battery and network |
| `.lock-bar` | Invisible window around all of it |
| `.lock-content` | All of it |
| `.lock-rise` | What comes up when it appears. `.shown` once it is there |
| `.lock-media` | Music |
| `.lock-media-art` | Album cover |
| `.lock-media-title` | Song |
| `.lock-media-artist` | Artist |
| `.lock-power` | A button. After a click also `.sure`, `.busy` or `.failed`, and `.on` while its menu is open |
| `.lock-face` | What is drawn in it. Move or color this one, so that the button stays where it is |
| `.lock-caption` | Name of the button under the mouse. `.shown` while there is one |
| `.lock-sessions` | Menu of "Switch session" |

An effect of your own, with your own curve:

```css
.lock-power .lock-face {
    transition: all 0.4s cubic-bezier(0.3, 2, 0.4, 1);
}
.lock-power:hover .lock-face {
    transform: rotate(-8deg) scale(1.1);
    background-color: var(--tertiary-container);
}
```

Use `transform`, `border-radius`, `box-shadow`, `opacity` and colors. `margin`, `padding` and `min-width` push the other
buttons away.

## AI chat

| Selector | What it is |
| --- | --- |
| `.ai-panel` | All of it. Its own look settings are in Customize > Windows > AI chat |
| `.ai-panel.docked` | When it's docked to the side |
| `.ai-window` | Invisible window around it |
| `.ai-panel-wrap` | Space around the panel |
| `.ai-resize-handle` | Edge that you drag to resize it |
| `.ai-header` | Top row |
| `.ai-title` | Title |
| `.ai-title-icon` | Icon next to it |
| `.ai-icon-16` | Small icons in the chat |
| `.ai-icon-18` | Bigger icons in the chat |
| `.ai-tabs .segment` | Chat and Web |
| `.ai-body` | Everything below the top row |
| `.ai-native` | The Chat tab |
| `.ai-messages` | All messages |
| `.ai-messages-scroll` | Area that scrolls them |
| `.ai-msg` | One message, yours or an answer |
| `.ai-msg-user` | Your message |
| `.ai-user-text` | Text in it |
| `.ai-msg-assistant` | Answer |
| `.ai-msg-assistant.streaming` | Answer that is still coming in |
| `.ai-msg-assistant.error` | Something went wrong |
| `.ai-error-text` | What went wrong |
| `.ai-msg-header` | Row above an answer |
| `.ai-msg-name` | Name of the model |
| `.ai-msg-action` | Copy button of an answer |
| `.ai-msg-content` | Text and code of an answer |
| `.ai-md` | Text of an answer |
| `.ai-thinking` | “Thinking…” |
| `.ai-thoughts` | Thoughts of the model |
| `.ai-thoughts.live` | While it is thinking |
| `.ai-thoughts-header` | Row that opens them |
| `.ai-thoughts-title` | Text in that row |
| `.ai-thoughts-content` | The thoughts themselves |
| `.ai-code` | Code block |
| `.ai-code-scroll` | Area that scrolls the code sideways |
| `.ai-code-header` | Row above the code |
| `.ai-code-lang` | Its language |
| `.ai-code-copy` | Its copy button |
| `.ai-code-text` | Code in it |
| `.ai-input-box` | Message field |
| `.ai-composer` | Everything at the bottom |
| `.ai-input` | Text that you type |
| `.ai-input-scroll` | Area that scrolls it |
| `.ai-placeholder` | Text in the empty field |
| `.ai-composer-bar` | Row below the text |
| `.ai-provider-button > button` | Button with the model |
| `.ai-provider-popover > contents` | Its menu |
| `.ai-provider-option` | One service in the menu |
| `.ai-provider-option.active` | The chosen one |
| `.ai-send` | Send button |
| `.ai-send.stop` | The same button while an answer comes in |
| `.ai-greeting` | Greeting in an empty chat |
| `.ai-greeting-sub` | Small text below it |
| `.ai-empty` | All of the empty chat |
| `.ai-empty-icon` | Icon above the greeting |
| `.ai-suggestions` | All suggestions together |
| `.ai-chip` | Suggestion |
| `.ai-earlier` | Your last chats |
| `.ai-link` | Button for all chats |
| `.ai-chat-row` | Chat in the list of your chats |
| `.ai-chat-row.active` | The open chat |
| `.ai-chat-open` | Name of a chat |
| `.ai-chat-row .confirm` | “Delete?” |

## AI chat: settings and Web tab

| Selector | What it is |
| --- | --- |
| `.ai-settings` | Settings of the chat, and the list of all chats |
| `.ai-settings-scroll` | Area that scrolls them |
| `.ai-settings-heading` | Title of the page |
| `.ai-settings-card` | One card |
| `.ai-settings-title` | Title of a card |
| `.ai-field-label` | Name above a field |
| `.ai-look-label` | Name of a switch or slider |
| `.ai-entry` | Text field |
| `.ai-prompt-input` | Field for instructions |
| `.ai-settings-hint` | Small explanation |
| `.ai-settings-status` | What happened with the API key |
| `.ai-web` | All of the Web tab |
| `.ai-web-toolbar` | Row with the address |
| `.ai-web-address` | The address |
| `.ai-laser-track` | Line while a page loads, all of it |
| `.ai-laser-progress` | The part that is done |
| `.ai-web-content` | Area of the web page |
| `.ai-web-scroll` | Area around the page itself |
| `.ai-web-placeholder` | Text when no page is open |
| `.ai-web-sidebar` | List of chatbots |
| `.ai-web-sidebar-title` | Its title |
| `.ai-web-provider-row` | Row with one chatbot |
| `.ai-web-provider` | The chatbot in it |
| `.ai-web-provider.active` | The open one |
| `.ai-web-favicon` | Its icon |
| `.ai-web-badge` | Letter when it has no icon |
| `.ai-web-domain` | Its address |
| `.ai-web-remove` | Button that removes it |
| `.ai-web-add` | Form for a new one |

## Customize

| Selector | What it is |
| --- | --- |
| `.settings-nav` | List of pages |
| `.settings` | All of this window |
| `.settings-top` | Row with the search |
| `.settings-search` | Search field |
| `.home-tile` | Square on the first page |
| `.home-title` | Its name |
| `.home-hint` | Small text in it |
| `.settings-tab` | One page in it |
| `.settings-tab.active` | The open page |
| `.settings-page` | The open page |
| `.settings-head` | Row with its title and the back button |
| `.settings-heading` | Title of a page |
| `.settings-section-title` | Title of a card |
| `.settings-section` | Card with its title |
| `.settings-section-head` | Title and small text of a card |
| `.section-fold` | Card that can be folded. `.open` while it is open |
| `.settings-card` | Card |
| `.settings-row` | One option |
| `.settings-title` | Name of an option |
| `.row-value` | Value at the end of a row |
| `.settings-row.found` | What the search points at |
| `.changed-dot` | Dot on what was changed |
| `.disclosure` | Row that opens something |
| `.disclosure-body` | What it opens |
| `.settings-rows` | List that can be sorted |
| `.settings-told` | Line at the bottom that says what was saved. `.bad` when something is wrong |
| `.compact-choice` | Small choice at the end of a row |
| `.shortcut-command` | What a shortcut runs, on the Shortcuts page |
| `.shortcut-item` | One shortcut |
| `.shortcut-keys` | Its keys. `.active` while it waits for new ones, `.unset` without any |
| `.shortcut-badge` | Note on a folded group |
| `.on-hover` | Buttons that only show under the mouse |
| `.layout-slot` | Place on a bar, on the Bar page |
| `.layout-slot.hidden-items` | Place for the ones that are not on a bar |
| `.preset-card` | Ready layout to choose. `.active` is the one in use |
| `.layout-chip` | Item in it |
| `.order-rows` | List that you sort by dragging |
| `.order-row` | One row in it |
| `.drop-before` | Row that something will be dropped in front of. `.drop-after` is the other side |
| `.dragging` | What you are dragging |
| `.icon-choice` | Icon to choose. `.active` is the chosen one |
| `.theme-card` | One theme |
| `.theme-card.active` | The one in use |
| `.theme-picture` | Its picture |
| `.theme-dots` | Its colors |
| `.theme-dot` | One color |
| `.theme-name` | Its name |
| `.theme-button` | Its buttons to edit, share and delete it |
| `.theme-file` | One picture of a theme |
| `.changes-bar` | Line above the pages with the theme that you change. `.changed` is when something isn't saved |
| `.scope-button` | Small button for "This theme" or "All themes" |
| `.settings-offer` | Small pop-up to choose something, such as how to share a theme |
| `.wallpaper-preview` | Small picture of the wallpaper |
| `.picture-choice` | Picture to choose. `.active` is the chosen one |
| `.color-dot` | Round button with a color |
| `.color-picker` | Color picker |
| `.color-shades` | Its field with all shades |
| `.color-slider` | Its slider. `.hue` is the one with all colors |
| `.color-preview` | Color that is chosen in it |
| `.css-reference` | This list |
| `.css-group` | Title in it |
| `.css-group-text` | Small text below that |
| `.css-entry` | One line in it |
| `.css-example` | One of the examples |
| `.css-example-picture` | Its picture |
| `.css-code` | Selector in the line |
| `.css-editor-frame` | Frame of the editor |
| `.css-editor` | Text in the editor |
| `.css-editor gutter` | Its line numbers |

## Used everywhere

| Selector | What it is |
| --- | --- |
| `*` | Everything. Good for fonts, not for transitions |
| `.icon` | Every icon. They are letters of a font, so size them with font-size |
| `.icon.fill` | Filled icons |
| `.card` | Card |
| `.card-title` | Title of a card |
| `.card-subtitle` | Small text below it |
| `.card-header` | First row of a card that can be folded |
| `.icon-button` | Round button with only an icon |
| `.icon-button.small` | Smaller one |
| `.icon-button.active` | One that is on |
| `.pill-button` | Button with text |
| `.pill-button.primary` | Highlighted one |
| `.pill-button.danger` | One that deletes something |
| `.pill-button.wide` | One as wide as its card |
| `.chip` | Small choice |
| `.chip.active` | The chosen one |
| `.segmented` | Row of joined buttons |
| `.segment` | One of them |
| `.segment.active` | The chosen one |
| `.list-item` | Row in a list, such as a Wi-Fi network |
| `.list-title` | Its name |
| `.list-subtitle` | Its small text |
| `.section-label` | Small heading |
| `.hint` | Small explanation |
| `.error-text` | What is wrong |
| `.empty-label` | Text of an empty list |
| `.empty-state` | Icon and text of an empty list |
| `.dim` | Less important text |
| `.accent` | Text and icons in the accent color |
| `.warn` | Text and icons in the error color |
| `.notice` | Message box |
| `entry` | Text field |
| `entry > text > placeholder` | Text in an empty field |
| `selection` | Text that is marked |
| `scale trough` | Slider, the whole track |
| `scale highlight` | Slider, the filled part |
| `scale slider` | Slider, the handle |
| `levelbar trough` | Bar that shows a level, the whole track |
| `levelbar block.filled` | The filled part |
| `levelbar block.low` | The filled part at a low level |
| `levelbar block.high` | The filled part at a high level |
| `popover.menu > contents` | Menu of a right click |
| `switch` | Switch |
| `switch:checked` | Switch that is on |
| `switch slider` | Its knob |
| `scrollbar slider` | Scroll bar |
| `tooltip` | Tooltip |
| `popover > contents` | Menu |

## States

Put them right after a selector, for example .bar-button:hover.

| Selector | What it is |
| --- | --- |
| `:hover` | The mouse is over it |
| `:active` | It is pressed |
| `:focus` | It has the keyboard |
| `:focus-within` | Something inside it has the keyboard |
| `:disabled` | It can't be used |
| `:checked` | A switch that is on |
| `:first-child` | The first one in its row |
| `:last-child` | The last one in its row |
| `:not(.active)` | Everything except |

## Colors

They follow the theme. Every color has a partner for the text on it, which starts with on-.

| Value | What it is |
| --- | --- |
| `var(--primary)` | Accent |
| `var(--on-primary)` | Text on the accent |
| `var(--primary-container)` | Calm accent, for backgrounds |
| `var(--on-primary-container)` | Text on it |
| `var(--secondary-container)` | Chosen buttons |
| `var(--on-secondary-container)` | Text on it |
| `var(--tertiary)` | Second accent |
| `var(--on-tertiary)` | Text on it |
| `var(--tertiary-container)` | Calm second accent |
| `var(--on-tertiary-container)` | Text on it |
| `var(--error)` | Warnings |
| `var(--on-error)` | Text on warnings |
| `var(--error-container)` | Calm warning |
| `var(--surface)` | Background of the bar |
| `var(--on-surface)` | Normal text |
| `var(--on-surface-variant)` | Less important text |
| `var(--surface-container-low)` | Cards |
| `var(--surface-container)` | Popups |
| `var(--surface-container-high)` | Buttons on cards |
| `var(--surface-container-highest)` | Buttons on popups |
| `var(--outline)` | Strong border |
| `var(--outline-variant)` | Faint border |
| `var(--shadow)` | Shadows |
| `alpha(var(--primary), 0.3)` | A color made see-through |
| `mix(var(--surface), var(--primary), 0.2)` | Two colors mixed, 20% of the second |

## Sizes and font

| Value | What it is |
| --- | --- |
| `var(--r-full)` | Fully round corners |
| `var(--r-xl)` | Corners of popups |
| `var(--r-lg)` | Corners of cards |
| `var(--r-md)` | Corners of smaller cards |
| `var(--r-sm)` | Corners of small buttons |
| `var(--r-xs)` | Smallest corners |
| `var(--r-workspace)` | Corners of a workspace in the bar |
| `var(--r-minimap-window)` | Corners of a window in it |
| `var(--r-overview-window)` | Corners of a window in the overview |
| `var(--bar-alpha-top)` | Opacity of the top bar, 0 to 1, for alpha(#142a18, var(--bar-alpha-top)). The other one is `var(--bar-alpha-bottom)` |
| `var(--bar-height-top)` | Height of the top bar. Also `var(--bar-height-bottom)` |
| `var(--bar-group-top)` | Height of the items in the top bar. Also `var(--bar-group-bottom)` |
| `var(--bar-button-top)` | Size of the buttons in the top bar. Also `var(--bar-button-bottom)` |
| `var(--bar-side-top)` | Space at both ends of the top bar. Also `var(--bar-side-bottom)` |
| `var(--panel-alpha)` | Opacity of popups, 0 to 1 |
| `var(--font)` | Font of the shell |
| `var(--dur)` | How long small animations take |
| `var(--dur-long)` | How long bigger ones take |
| `var(--lock-ease)` | Curve of movements on the lock screen |

## Properties

The ones that are used most. All of them are in the GTK documentation at docs.gtk.org/gtk4/css-properties.html.

| Property | What it does |
| --- | --- |
| `color: var(--primary);` | Text and icon color |
| `background-color: var(--surface);` | Background color |
| `background-image: linear-gradient(to right, var(--primary), var(--tertiary));` | Gradient, covers the background color |
| `background-image: url("file:///home/you/picture.png");` | Picture, needs the full path |
| `background-size: cover;` | How a picture fills its area |
| `background: none;` | No background |
| `border: 1px solid var(--outline);` | Border |
| `border-radius: 12px;` | Round corners |
| `padding: 4px 12px;` | Space inside: top and bottom, then the sides |
| `margin: 4px;` | Space outside |
| `min-width: 40px;` | Smallest width |
| `min-height: 40px;` | Smallest height |
| `font-size: 14px;` | Text size |
| `font-weight: 700;` | Bold text, 100 to 900 |
| `font-family: "JetBrains Mono";` | Font |
| `letter-spacing: 1px;` | Space between letters |
| `opacity: 0.6;` | See-through, with everything inside |
| `box-shadow: 0 4px 12px alpha(var(--shadow), 0.4);` | Shadow |
| `text-shadow: 0 1px 4px var(--shadow);` | Shadow behind text |
| `transition: background-color 200ms ease;` | Smooth change, for example on hover |

## Live values

They change by themselves, so a style can show what your PC is doing. They work in the bar, the sidebar and the lock screen. Write them inside of calc(), for example
linear-gradient(to right, var(--primary) calc(var(--battery) * 1%), transparent 0). You can't divide by a live value.

| Value | What it is |
| --- | --- |
| `var(--hour-hand)` | Angle of the hour hand, for rotate(var(--hour-hand)) |
| `var(--minute-hand)` | Angle of the minute hand |
| `var(--second-hand)` | Angle of the second hand |
| `var(--hour)` | Hour, 0 to 23 |
| `var(--minute)` | Minute, 0 to 59 |
| `var(--second)` | Second, 0 to 59 |
| `var(--battery)` | Charge, 0 to 100. Always 100 without a battery |
| `var(--volume)` | Volume, 0 to 100. Muted is 0 |
| `var(--brightness)` | Brightness of the screen, 0 to 100 |
| `var(--cpu)` | Use of the processor, 0 to 100 |
| `var(--memory)` | Use of the memory, 0 to 100 |
| `var(--temperature)` | Temperature of the processor in °C, 0 to 100 |
| `var(--song)` | How much of the song is over, 0 to 100 |

A hand is a thin part that turns around the point in `transform-origin`:

```css
.lock-minute {
    min-width: 6px;
    min-height: 122px;
    margin-bottom: 94px;
    background-color: var(--primary);
    transform-origin: 50% 108px;
    transform: rotate(var(--minute-hand));
}
```

## Examples

"Examples" in Customize > Themes shows the CSS of the Forest and Panda themes, and small examples that you can add to a theme with a click and then change. They are files in
[`windows/settings/pages/editor/examples`](../windows/settings/pages/editor/examples):

- **Clock with hands**: hides the time on the lock screen and draws a clock with hands there.
- **Battery bar**: the whole bar shows how full the battery is.
- **Bar that fills up**: battery, song and clock in the bar show how full they are.
- **Neon bar**: a dark bar that glows.
