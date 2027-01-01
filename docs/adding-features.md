# Adding something

Read [architecture.md](architecture.md) first, it is short.

## An item in the bar

As an example, a button that turns the night light on and off.

1. The widget, `bar/items/NightLight.tsx`:

   ```tsx
   // Button for the night light.
   import { nightLight, setNightLightEnabled } from "../../shared/services/power/night-light"
   import { Icon } from "../../shared/ui/Icon"

   export function NightLight() {
       return (
           <button
               class={nightLight((on) => `bar-button ${on ? "active" : ""}`)}
               tooltipText="Night light"
               onClicked={() => setNightLightEnabled(!nightLight.peek())}
           >
               <Icon name="nightlight" size={20} />
           </button>
       )
   }
   ```

   `bar-button` is a round button, `bar-group` a pill with more room.

2. Its name: add `| "nightlight"` to `BarModule` in `shared/settings/bar-layouts.ts`.
3. Its title and icon for Customize: add it to `MODULE_INFO` in `shared/settings/bar.ts`. Icon names are on
   [fonts.google.com/icons](https://fonts.google.com/icons).
4. Connect them: add `nightlight: () => <NightLight />` to `ITEMS` in `bar/items/index.tsx`.
5. Restart the shell. It is now under "Hidden" in Customize > Bar, ready to be placed.

Colors, background, and middle and right click commands work by themselves. For options of its own, add a case to
`OwnOptions` in `windows/settings/pages/bar/ItemOptions.tsx` and read them with `itemOption("nightlight", "name", fallback)`.

## A part of the sidebar

| What | Widget | Name and icon in `shared/settings/sidebar-parts.ts` |
| --- | --- | --- |
| Section | a folder in `sidebar/`, then `SECTION_WIDGETS` in `sidebar/Sidebar.tsx` | `SECTIONS` |
| Round button | `TOGGLE_WIDGETS` in `sidebar/quick-toggles/QuickToggles.tsx` | `TOGGLES` |
| Slider | `SLIDER_WIDGETS` in `sidebar/sliders/Sliders.tsx` | `SLIDERS` |
| Button at the top | `BUTTON_ACTIONS` in `sidebar/Header.tsx` | `BUTTONS` |

Both need the same id. Then turn it on in Customize > Sidebar.

Its own options go into `OPTIONS`, and its background into `BACKGROUNDS`, in `windows/settings/pages/sidebar/parts.tsx`.

## A window

1. Make a folder in `windows/` with a component that returns `<Popup name="...">`. `windows/session/Session.tsx` is a
   short one to copy. `Popup` takes care of the position, the animation and closing with Esc.
2. Create it in `createWindows()` in `app.tsx`.
3. Open it with `togglePopup("name")`, or `ags request toggle name`.
4. For its own background in Customize, add it to `Surface` in `shared/settings/types.ts` and to `SURFACES` in
   `shared/settings/surfaces.ts`, and to `windowScreens` in `windows/settings/pages/windows/screens.tsx`. Its own options go into
   `OPTIONS` there.

## An option

1. One line in `shared/settings/options.ts`. If it isn't just text, a number or a switch, with a check, see
   [architecture.md](architecture.md#options).
2. A row on the screen of the thing it belongs to, in `windows/settings/pages/`: a bar item, a part of the sidebar, a
   window. Everything about one thing is on one screen, so don't start a page for one kind of option. The rows are in `windows/settings/rows/`: `SwitchRow`, `SliderRow`,
   `ChoiceRow`, `TextRow`, `ColorRow` and so on. The search finds it by itself. Rarely used ones go into a
   `<Section folded>` or a `<Disclosure>`, so that pages stay short.
   A button whose result can't be seen says what it did with `tell()` from `windows/settings/feedback.tsx`.

## A command

Add it to the file in `commands/` that fits, and to the text in `commands/help.ts`. Return a text to answer something else
than "ok".

## A program for a job

Another terminal, screenshot tool or wallpaper program is one more entry in `TOOLS` in `shared/lib/tools.ts`.

## A ready-made theme

A new folder in `assets/themes`, and nothing else. The shell finds it at the next start:

| File | What is in it |
| --- | --- |
| `theme.json` | Name, order in the list, and the colors and wallpaper for dark and for light. `look` can have values of other options too, such as `"theme.barOpacity": 0.9`. Copy one from another theme |
| `pictures/` | Both wallpapers, and what `style.css` uses. No two themes may have a wallpaper with the same name |
| `style.css` | Only when it is more than colors, see [styling.md](styling.md#styles-that-are-not-in-styles) |
| `attribution.txt` | Who made the pictures |

Themes that somebody saved are laid out the same way, in `~/.config/ags-shell/themes`. What somebody changed in a ready-made one is in
`~/.config/ags-shell/changes`, with the name of its folder, and wins over what is in `assets/themes`. So don't rename that folder.

## An AI service

Name and default model go in `shared/services/desktop/ai/providers.ts`, the request in `stream.ts` and reading the answer in
`parsers.ts` next to it. Anything that speaks the OpenAI format needs no code: set its address in the chat's settings.
A service whose address can be changed also belongs in `DEFAULT_URLS`, so that `servers.ts` asks before using another one.

## Its texts

- **Only write what the heading doesn't say.** A clear heading without a text below is best: "GTK Inspector", "Color when full".
- **Speak to the user, in whole sentences.** Say what they can do and how: "You can copy your style by using the share button."
  and not "The share button of a style adds a copy."
- **Name things.** "It", "they", "this one" and "wins" leave open what is meant: "If two styles change the same thing, the shell uses
  the lower one."
- **Warn directly.** Say what can happen to them, then what to do: "Restart your PC now to finish. If you log out before that, you may
  not see a login screen."
- **Only give steps that work.** Try them first, also "turn this switch off and on again".
- Buttons with an icon only need their name: "Delete", "Move up".

## Its look

Give widgets a class, style it in `styles/`, and add the class to the tables in [css.md](css.md). Customize > Themes
shows those tables to the user. More in [styling.md](styling.md).
