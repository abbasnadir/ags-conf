// The fonts of other programs. The shell doesn't save them with its own settings, so they don't come along with
// ~/.config/ags-shell. They are in two places, because programs look in different ones:
// - The settings of the desktop, for everything made with GTK. Others can change them too, so this is what is shown.
// - fontconfig, which nearly everything else asks when no font is chosen: Qt, terminals, browsers and more.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import { createState } from "gnim"
import { ensureDir, exists, readText, writeText } from "../../lib/util"
import { Option } from "../../settings/store"
import { notify } from "../desktop/notifications"

const SCHEMA = "org.gnome.desktop.interface"
// Asking for one that isn't installed would stop the shell.
const schema = Gio.SettingsSchemaSource.get_default()?.lookup(SCHEMA, true)
const settings = schema ? new Gio.Settings({ settingsSchema: schema }) : null

/** Has the size at its end, such as "Adwaita Sans 11" */
const familyOf = (font: string) => Pango.FontDescription.from_string(font).get_family() ?? ""

const FOLDER = `${GLib.get_user_config_dir()}/fontconfig/conf.d`

/** `stands` are the names that programs use when any font of this kind will do. Null takes the file away. */
function writeRule(file: string, stands: string[], font: string | null) {
    const path = `${FOLDER}/${file}`
    if (font === null) return !exists(path) || GLib.unlink(path) === 0
    const name = GLib.markup_escape_text(font, -1)
    const rules = stands.map((s) => `  <alias binding="strong"><family>${s}</family><prefer><family>${name}</family></prefer></alias>`)
    const text = [
        '<?xml version="1.0"?>',
        '<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">',
        "<!-- Made by the AGS shell. Choose another font in Customize > Personalization, or delete this file. -->",
        "<fontconfig>",
        ...rules,
        "</fontconfig>",
        "",
    ].join("\n")
    ensureDir(FOLDER)
    return readText(path) === text || writeText(path, text)
}

function desktopFont(key: string, file: string, stands: string[]) {
    const has = settings && schema!.has_key(key)
    const read = () => (has && settings.get_user_value(key) ? familyOf(settings.get_string(key)) : "")
    const [get, setState] = createState(read())
    if (has) settings.connect(`changed::${key}`, () => setState(read()))
    const option: Option<string> = Object.assign(() => get(), {
        get,
        peek: () => get.peek(),
        set(name: string) {
            if (!has) return
            if (name) {
                const font = Pango.FontDescription.from_string(settings.get_string(key))
                font.set_family(name)
                // Bold or italic was meant for the font from before.
                font.unset_fields(Pango.FontMask.STYLE | Pango.FontMask.WEIGHT | Pango.FontMask.STRETCH | Pango.FontMask.VARIANT)
                settings.set_string(key, font.to_string())
            } else settings.reset(key)
            if (!writeRule(file, stands, name || null))
                notify("Some apps don't get the new font", `The shell can't change ${FOLDER}. Apps that are made with GTK use the font anyway.`)
        },
    })
    return { option, usual: has ? familyOf(settings.get_default_value(key)?.get_string()[0] ?? "") : "", canSet: !!has }
}

export const systemFont = desktopFont("font-name", "60-ags-shell-system.conf", ["sans-serif", "system-ui"])
/** For terminals and code */
export const terminalFont = desktopFont("monospace-font-name", "60-ags-shell-terminal.conf", ["monospace"])
