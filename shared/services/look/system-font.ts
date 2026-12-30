// The font of other programs. It isn't saved by the shell: this is the setting of the desktop itself, which others can
// change too. So it also doesn't come along with ~/.config/ags-shell.
import Gio from "gi://Gio"
import Pango from "gi://Pango"
import { createState } from "gnim"
import { Option } from "../../settings/store"

const SCHEMA = "org.gnome.desktop.interface"
const KEY = "font-name"

// Asking for one that isn't installed would stop the shell.
const schema = Gio.SettingsSchemaSource.get_default()?.lookup(SCHEMA, true)
const settings = schema?.has_key(KEY) ? new Gio.Settings({ settingsSchema: schema }) : null

/** Has the size at its end, such as "Adwaita Sans 11" */
const familyOf = (font: string) => Pango.FontDescription.from_string(font).get_family() ?? ""
const read = () => (settings?.get_user_value(KEY) ? familyOf(settings.get_string(KEY)) : "")

const [get, setState] = createState(read())
settings?.connect(`changed::${KEY}`, () => setState(read()))

export const canSetSystemFont = settings !== null
export const usualSystemFont = familyOf(settings?.get_default_value(KEY)?.get_string()[0] ?? "")

/** "" = the usual one */
export const systemFont: Option<string> = Object.assign(() => get(), {
    get,
    peek: () => get.peek(),
    set(name: string) {
        if (!settings) return
        if (!name) return settings.reset(KEY)
        const font = Pango.FontDescription.from_string(settings.get_string(KEY))
        font.set_family(name)
        // Bold or italic was meant for the font from before.
        font.unset_fields(Pango.FontMask.STYLE | Pango.FontMask.WEIGHT | Pango.FontMask.STRETCH | Pango.FontMask.VARIANT)
        settings.set_string(KEY, font.to_string())
    },
})
