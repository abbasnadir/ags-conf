# Custom CSS

Customize > Custom CSS changes the look of any part of the shell. Each style is a file in
`~/.config/ags-shell/css`, so you can also edit them in your own editor or share them. Changes show up
at once, without a restart.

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
  later style wins. Your styles always win over the ones of the shell, and `!important` doesn't exist.
- If a style makes the shell unusable: `ags request css off`, fix it, then `ags request css on`. If the shell stops
  twice right after loading your styles, they are switched off at the next start.

This is GTK CSS, not the CSS of browsers. There is no `display`, `position`, `width`, `height`, `float`
or `z-index`, and no nesting. Use `min-width`, `min-height`, `margin` and `padding` for sizes.

**Pictures.** `url()` only loads pictures from this PC, with their full path. Web addresses, `@import` and `\`
outside of quotes are left out, so a style from somebody else can't contact anyone. Pictures of more than 225
million pixels are left out too, and so is a style with more than 100 brackets inside of each other.

**Speed.** A style is read once when it changes and costs nothing after that. The exceptions are endless
animations (`infinite`), which redraw all the time, and `blur()` on large areas. The editor warns about
both.

The tables below are also what the settings window shows.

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
| `.bar-group` | Pill around an item, such as the clock |
| `.bar-button` | Round button, such as the launcher |
| `.bar-button.active` | Button whose popup is open |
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
| `.clock-time` | Time in the clock |
| `.clock-date` | Date in the clock |
| `.media-mini-art` | Album cover |
| `.media-mini-state` | Play icon on the cover |
| `.media-mini-title` | Song title |
| `.tray-item` | One tray icon |
| `.tray-toggle` | Arrow that folds the tray |
| `.indicator` | One status icon |
| `.indicator.accent` | Status icon that is switched on, such as the gaming mode |
| `.indicator.warn` | Status icon that warns, such as the muted microphone |
| `.battery-indicator` | Battery icon and number, `.colored` while they have the color of the charge |
| `.battery-line` | Charge line under the battery icon |
| `.badge` | Number on the bell |
| `.corner-bar` | Rounded corners next to a bar. Its color fills them |
| `.corner-screen` | Rounded corners of the screen |

## Workspaces in the bar

| Selector | What it is |
| --- | --- |
| `.workspaces` | All of them together |
| `.workspace` | One workspace |
| `.workspace.active` | The one you're on |
| `.workspace.occupied` | Has windows |
| `.workspace.empty` | Has no windows |
| `.workspace.special` | Magic workspace |
| `.minimap` | Small picture of a workspace |
| `.minimap-client` | One window in it |
| `.minimap-client.focused` | The focused window |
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
| `.popup-title` | Title of a popup |
| `#sidebar` | Sidebar |
| `#overview` | Overview and launcher |
| `#shortcuts` | List of all shortcuts |
| `#media` | Music popup |
| `#wallpaper` | Wallpaper picker |
| `#settings` | This window |
| `#session` | Power menu |

## Sidebar

| Selector | What it is |
| --- | --- |
| `.sidebar` | All of it |
| `.sidebar-greeting` | Your name |
| `.sidebar-uptime` | Time since the start |
| `.tile` | Wi-Fi and Bluetooth tile |
| `.tile.wifi` | Only the Wi-Fi tile. The other one is `.tile.bluetooth` |
| `.tile.active` | Tile that is on |
| `.tile-icon` | Icon in a tile |
| `.tile-title` | Name in a tile |
| `.tile-subtitle` | Small text in a tile |
| `.tile-expand` | Arrow of a tile |
| `.tile-divider` | Line before the arrow |
| `.round-toggle` | Small round switch |
| `.round-toggle.active` | Round switch that is on |
| `.sliders` | Card with the volume and brightness sliders |
| `.slider-row` | One slider with its icon |
| `.slider-value` | Number next to a slider |
| `.laptop-card` | Performance card |
| `.stats` | Temperatures and fans |
| `.stat-label` | Name of a value, such as CPU |
| `.stat-value` | The value |
| `.sidebar-media` | Music in the sidebar |
| `.tabs-card` | Card with notifications and calendar |
| `.tab` | One tab |
| `.tab.active` | The open tab |
| `.calendar` | Calendar |
| `.calendar-title` | Month above it |
| `.calendar-weekday` | Names of the days |
| `.calendar-day` | One day |
| `.calendar-day.today` | Today |
| `.calendar-pick` | A month or year to pick |
| `.calendar-dot` | Dot on days with tasks |
| `.todo-item` | One task |
| `.todo-item.done` | Finished task |
| `.pairing` | Question while pairing a Bluetooth device |
| `.pairing-code` | Number in it |
| `.sign-in` | Hint that the network has a sign-in page |
| `.page-title` | Title of the Wi-Fi, Bluetooth and sound pages |

## Notifications and volume display

| Selector | What it is |
| --- | --- |
| `.notification` | One notification |
| `.notification.popup` | Only the ones that pop up |
| `.notification.critical` | Urgent ones |
| `.notif-app` | Name of the app |
| `.notif-app-icon` | Its icon |
| `.notif-time` | Time |
| `.notif-summary` | Title |
| `.notif-body` | Text |
| `.notif-image` | Picture |
| `.notif-action` | Button |
| `.notif-close` | Close button |
| `.osd` | Volume and brightness display |
| `.osd-icon` | Its icon |
| `.osd-level` | Its bar |
| `.osd-label` | Its number |

## Overview and launcher

| Selector | What it is |
| --- | --- |
| `.overview-search` | Search field |
| `.overview-entry` | Text in it |
| `.overview-modes .chip` | Buttons under the search field |
| `.overview-workspace` | One workspace |
| `.overview-workspace.current` | The one you're on |
| `.overview-workspace-title` | Its name |
| `.overview-workspace-canvas` | Its picture |
| `.overview-window` | One window in it |
| `.overview-window.focused` | The focused window |
| `.overview-window-title` | Title of a window |
| `.overview-specials` | Row with the magic workspaces |
| `.overview-result` | One search result |
| `.overview-result.active` | The selected one |
| `.overview-result-icon` | Its icon |
| `.overview-result-title` | Its name |
| `.overview-result-subtitle` | Its small text |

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
| `.media-round` | Round player |
| `.media-waves` | Waves around its cover, drawn in the accent color |
| `.media-art` | Album cover |
| `.media-art.round` | Round album cover |
| `.media-title` | Song |
| `.media-artist` | Artist |
| `.media-play` | Play button |
| `.media-progress` | Position slider and times |
| `.media-controls` | Row of buttons |
| `.wallpaper-thumb` | One wallpaper |
| `.wallpaper-thumb.active` | The current one |
| `.session-button` | Button in the power menu |
| `.session-button.danger` | Restart and shut down |
| `.session-title` | Its title |
| `.session-label` | Text under a button |

## Lock screen

Only the bottom of it. The rest is `hyprlock`, and changed in Customize > Lock screen, which also has effects and curves.

| Selector | What it is |
| --- | --- |
| `.lock-status` | Battery and network |
| `.lock-media` | Music |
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
| `.ai-header` | Top row |
| `.ai-msg-user` | Your message |
| `.ai-msg-assistant` | Answer |
| `.ai-md` | Text of an answer |
| `.ai-thoughts` | Thoughts of the model |
| `.ai-code` | Code block |
| `.ai-code-text` | Code in it |
| `.ai-input-box` | Message field |
| `.ai-send` | Send button |
| `.ai-greeting` | Greeting in an empty chat |
| `.ai-chip` | Suggestion |
| `.ai-chat-row` | Chat in the list of your chats |

## Settings window

| Selector | What it is |
| --- | --- |
| `.settings-nav` | List of pages |
| `.settings-tab` | One page in it |
| `.settings-tab.active` | The open page |
| `.settings-heading` | Title of a page |
| `.settings-section-title` | Title of a card |
| `.settings-card` | Card |
| `.settings-row` | One option |
| `.settings-title` | Name of an option |
| `.shortcut-command` | What a shortcut runs, on the Shortcuts page |
| `.layout-slot` | Place on a bar, on the Bar page |
| `.layout-chip` | Item in it |
| `.theme-card` | One theme |

## Used everywhere

| Selector | What it is |
| --- | --- |
| `*` | Everything. Good for fonts, not for transitions |
| `.icon` | Every icon. They are letters of a font, so size them with font-size |
| `.icon.fill` | Filled icons |
| `.card` | Card |
| `.card-title` | Title of a card |
| `.icon-button` | Round button with only an icon |
| `.pill-button` | Button with text |
| `.pill-button.primary` | Highlighted one |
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
| `.dim` | Less important text |
| `.accent` | Text and icons in the accent color |
| `.warn` | Text and icons in the error color |
| `.notice` | Message box |
| `entry` | Text field |
| `scale trough` | Slider, the whole track |
| `scale highlight` | Slider, the filled part |
| `scale slider` | Slider, the handle |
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
| `var(--font)` | Font of the shell |
| `var(--dur)` | How long small animations take |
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

## Examples

### Clock in the accent color

```css
#item-clock .clock-time {
    color: var(--primary);
}
#item-clock .clock-date {
    color: var(--on-surface);
}
```

### Outlined bar items

```css
.bar-group {
    background-color: transparent;
    border: 1px solid var(--outline-variant);
}
```

### Gradient on the active workspace

```css
.workspace.active {
    background-image: linear-gradient(to right, alpha(var(--primary), 0.5), alpha(var(--tertiary), 0.5));
}
```

### Square corners on popups

```css
.popup-surface {
    border-radius: 4px;
}
```

### Flat popups without shadow

```css
.popup-surface,
.osd,
.notification.popup {
    box-shadow: none;
    border: none;
}
```

### Bigger icons in the bar

```css
.bar .icon {
    font-size: 22px;
}
```

### Line under the bar

```css
.bar.top {
    border-bottom: 2px solid alpha(var(--primary), 0.6);
}
```
