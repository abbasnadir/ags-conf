# Changing the look

There are two ways:

- **Only for you**: Customize > Custom CSS. Changes show up at once and survive updates. See [css.md](css.md).
- **In the shell itself**: the files in `styles/`. Restart the shell to see changes.

## Files

`styles/main.scss` lists every file. Later files win over earlier ones, so keep the order.

| Folder | What it styles |
| --- | --- |
| `styles/shared/` | Buttons, cards, inputs, popups: everything that shows up in several places |
| `styles/bar/` | One file per bar item |
| `styles/sidebar/` | One file per part of the sidebar |
| `styles/windows/` | One file or folder per window |

To find the file of something you see, open Customize > Custom CSS > Inspect CSS, move the mouse over it, and search `styles/`
for the class on the card.

## Rules

- **No fixed colors.** The palette changes with the wallpaper. Start the file with `@use "../shared/lib" as *;` and use:

  | Write | Meaning |
  | --- | --- |
  | `c(primary)` | A color of the palette |
  | `ca(on-surface, 0.08)` | The same, see-through |
  | `cm(surface, primary, 0.1)` | Two colors mixed |
  | `$r-lg`, `$r-full` | Round corners that follow the Roundness option |
  | `$dur`, `$dur-long` | How long a `transition` takes, follows the speed in Customize |
  | `@include state-layer` | Hover and pressed state of a button |

  All colors are in [css.md](css.md#colors).
- **It is GTK CSS**, not the CSS of browsers: no `display`, `position`, `width` or `height`.
- **A new file** needs a line in `styles/main.scss`.
- **Don't rename classes** without need, other people's custom CSS uses them.

## Styles that are not in `styles/`

- What depends on an option is made in `shared/services/look/`: backgrounds in `surface-css.ts`, colors of bar items in
  `item-css.ts`.
- A ready-made theme that is more than colors has a folder in `assets/themes` with a `style.css` and its pictures. Its name is in
  `THEME_STYLES` in `shared/lib/pictures.ts`, and its colors are in `ready-themes.ts`. It is written like
  [custom CSS](css.md#next-to-the-bars), wins over `styles/`, and what somebody picks in Customize wins over it.
- The charge line and the fill of the bar follow the battery and are in `shared/services/look/charge.ts`.
- Album covers and wallpapers are set right on their widget, with `css={pictureStyle(path)}`.

## How it gets on the screen

`main.scss` is compiled with placeholders such as `var(--primary)`. `shared/services/look/theme.ts` fills in the palette and
the options, adds the generated styles, and loads the result. It does this again when the wallpaper or an option changes.
