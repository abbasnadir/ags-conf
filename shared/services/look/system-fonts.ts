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
import { ALL_WEIGHTS, nearest, WEIGHTS } from "./fonts"

const SCHEMA = "org.gnome.desktop.interface"
// Asking for one that isn't installed would stop the shell.
const schema = Gio.SettingsSchemaSource.get_default()?.lookup(SCHEMA, true)
const settings = schema ? new Gio.Settings({ settingsSchema: schema }) : null

/** Has the size at its end, such as "Adwaita Sans 11" */
const familyOf = (font: string) => Pango.FontDescription.from_string(font).get_family() ?? ""

const FOLDER = `${GLib.get_user_config_dir()}/fontconfig/conf.d`

type Style = { family: string; weight: number; italic: boolean }

/** `stands` are the names that programs use when any font of this kind will do. Null takes the file away. */
function writeRule(file: string, stands: string[], font: Style | null) {
    const path = `${FOLDER}/${file}`
    if (font === null) return !exists(path) || GLib.unlink(path) === 0
    const name = GLib.markup_escape_text(font.family, -1)
    // Only for programs that don't ask for bold or italic themselves. The shell and its lock screen have their own weight.
    const others = ["gjs", "hyprlock"].map((name) => `<test qual="all" name="prgname" compare="not_eq"><string>${name}</string></test>`).join("")
    const change = (family: string, test: string, edit: string) =>
        `  <match target="pattern">${others}<test qual="first" name="family"><string>${family}</string></test><test qual="all" ${test}</test><edit ${edit}</edit></match>`
    const styled = (family: string) => [
        ...(font.weight !== 400
            ? [change(family, 'name="weight" compare="less_eq"><const>medium</const>', `name="weight" mode="assign"><int>${WEIGHTS[nearest(ALL_WEIGHTS, font.weight)].fc}</int>`)]
            : []),
        ...(font.italic ? [change(family, 'name="slant"><const>roman</const>', 'name="slant" mode="assign"><const>italic</const>')] : []),
    ]
    const text = [
        '<?xml version="1.0"?>',
        '<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">',
        "<!-- Made by the AGS shell. Choose another font in Customize > Personalization, or delete this file. -->",
        "<fontconfig>",
        ...stands.flatMap(styled),
        // GTK only takes the name and the size from the settings of the desktop, and then asks for it in regular.
        ...styled(name),
        ...stands.map((s) => `  <alias binding="strong"><family>${s}</family><prefer><family>${name}</family></prefer></alias>`),
        "</fontconfig>",
        "",
    ].join("\n")
    ensureDir(FOLDER)
    return readText(path) === text || writeText(path, text)
}

function desktopFont(key: string, file: string, stands: string[]) {
    const has = settings && schema!.has_key(key)
    const read = (): Style | null => {
        if (!has || !settings.get_user_value(key)) return null
        const font = Pango.FontDescription.from_string(settings.get_string(key))
        return { family: font.get_family() ?? "", weight: font.get_weight(), italic: font.get_style() !== Pango.Style.NORMAL }
    }
    const usual = has ? familyOf(settings.get_default_value(key)?.get_string()[0] ?? "") : ""
    const [style, setStyle] = createState(read(), { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) })
    if (has) settings.connect(`changed::${key}`, () => setStyle(read()))

    /** Null goes back to the default. */
    function save(change: Partial<Style> | null) {
        if (!has) return
        const next = change && { ...(read() ?? { family: usual, weight: 400, italic: false }), ...change }
        if (next) {
            const font = Pango.FontDescription.from_string(settings.get_string(key))
            font.unset_fields(Pango.FontMask.STRETCH | Pango.FontMask.VARIANT)
            font.set_family(next.family)
            font.set_weight(next.weight as Pango.Weight)
            font.set_style(next.italic ? Pango.Style.ITALIC : Pango.Style.NORMAL)
            settings.set_string(key, font.to_string())
        } else settings.reset(key)
        setStyle(read())
        if (!writeRule(file, stands, next))
            notify("Some apps don't get the new font", `The shell can't change ${FOLDER}. Apps that are made with GTK use the font anyway.`)
    }
    function option<T>(of: (style: Style | null) => T, set: (value: T) => void): Option<T> {
        const get = style(of)
        return Object.assign(() => get(), { get, peek: () => of(style.peek()), set })
    }
    return {
        family: option((s) => s?.family ?? "", (family) => save(family ? { family } : null)),
        weight: option((s) => String(s?.weight ?? ""), (weight) => (weight || style.peek()) && save({ weight: Number(weight) || 400 })),
        italic: option((s) => s?.italic ?? false, (italic) => italic !== (style.peek()?.italic ?? false) && save({ italic })),
        usual,
        canSet: !!has,
    }
}

export const systemFont = desktopFont("font-name", "60-ags-shell-system.conf", ["sans-serif", "system-ui"])
/** For terminals and code */
export const terminalFont = desktopFont("monospace-font-name", "60-ags-shell-terminal.conf", ["monospace"])
