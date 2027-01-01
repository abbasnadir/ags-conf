// Fonts that came with your themes. They aren't installed, so other programs don't find them by themselves.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { CACHE_DIR, ensureDir, exists, sh, writeText } from "../../lib/util"
import { fileSum, folderThemes, isAllowed, themeChanges, themeFile } from "./theme-folders"

/** The names that styles use for a font */
export const familiesOf = async (path: string) =>
    [...new Set((await sh(["fc-scan", "-f", "%{family}\\n", path])).split(/[,\n]/).map((f) => f.trim()))].filter(Boolean)

/** The same at once, for when a font is about to be loaded */
export function familiesNow(path: string) {
    const [, output] = GLib.spawn_sync(null, ["fc-scan", "-f", "%{family}\\n", path], null, GLib.SpawnFlags.SEARCH_PATH, null)
    return new TextDecoder().decode(output ?? new Uint8Array()).split(/[,\n]/).map((f) => f.trim()).filter(Boolean)
}

const plain = (name: string) => name.toLowerCase().replace(/\s+/g, "")
export const isSameFont = (a: string, b: string) => plain(a) === plain(b)

/** Themes with fonts that you allowed */
export const themesWithFonts = () => [...folderThemes.peek(), ...themeChanges.peek()].filter((t) => t.fonts.length > 0 && isAllowed(t))

/** The files of a font that came with one of your themes. Empty when none has it. */
export async function themeFontFiles(name: string) {
    for (const theme of themesWithFonts()) {
        const found: string[] = []
        for (const font of theme.fonts) {
            const path = themeFile(theme, font)
            if (path && (await familiesOf(path)).some((f) => isSameFont(f, name))) found.push(path)
        }
        if (found.length) return found
    }
    return []
}

const COPIES = `${CACHE_DIR}/theme-fonts`

/** Puts only the fonts that you allowed into a folder. Other programs would also load everything else that is in the one of the theme. */
function copiedFonts(): boolean {
    const wanted = new Map(themesWithFonts().flatMap((t) => t.fonts.flatMap((f) => themeFile(t, f) ?? [])).map((path) => [fileSum(path), path]))
    if (!wanted.size && !exists(COPIES)) return false
    ensureDir(COPIES)
    for (const info of Gio.File.new_for_path(COPIES).enumerate_children("standard::name", 0, null)) {
        if (!wanted.delete(info.get_name())) GLib.unlink(`${COPIES}/${info.get_name()}`)
    }
    for (const [sum, path] of wanted) {
        // Under another name first, so that half a file is never taken for the font.
        const unfinished = `${COPIES}/unfinished`
        Gio.File.new_for_path(path).copy(Gio.File.new_for_path(unfinished), Gio.FileCopyFlags.OVERWRITE, null, null)
        GLib.rename(unfinished, `${COPIES}/${sum}`)
    }
    return themesWithFonts().length > 0
}

/** The variables that let another program find them too. It still knows all fonts that are installed. */
export function fontVariables(): Record<string, string> {
    const usual = GLib.getenv("FONTCONFIG_FILE") || `${GLib.getenv("FONTCONFIG_PATH") || "/etc/fonts"}/fonts.conf`
    try {
        if (!copiedFonts() || !usual.startsWith("/") || !exists(usual)) return {}
    } catch (e) {
        // Locking is more important than how it looks.
        console.error("fonts of themes:", e)
        return {}
    }
    const written = (path: string) => GLib.markup_escape_text(path, -1)
    const lines = [`<include>${written(usual)}</include>`, `<dir>${written(COPIES)}</dir>`]
    const file = `${CACHE_DIR}/fonts.conf`
    ensureDir(CACHE_DIR)
    return writeText(file, `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig>\n${lines.join("\n")}\n</fontconfig>\n`) ? { FONTCONFIG_FILE: file } : {}
}
