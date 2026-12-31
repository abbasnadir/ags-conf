// Fonts that came with your themes. They aren't installed, so other programs don't find them by themselves.
import GLib from "gi://GLib"
import { CACHE_DIR, ensureDir, exists, sh, writeText } from "../../lib/util"
import { folderThemes, isAllowed, themeFile } from "./theme-folders"

/** The names that styles use for a font */
export const familiesOf = async (path: string) =>
    [...new Set((await sh(["fc-scan", "-f", "%{family}\\n", path])).split(/[,\n]/).map((f) => f.trim()))].filter(Boolean)

const plain = (name: string) => name.toLowerCase().replace(/\s+/g, "")
export const isSameFont = (a: string, b: string) => plain(a) === plain(b)

/** Themes with fonts that you allowed */
export const themesWithFonts = () => folderThemes.peek().filter((t) => t.fonts.length > 0 && isAllowed(t))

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

/** The variables that let another program find them too. It still knows all fonts that are installed. */
export function fontVariables(): Record<string, string> {
    const folders = new Set(themesWithFonts().flatMap((t) => t.fonts.flatMap((f) => themeFile(t, f) ?? [])).map((path) => GLib.path_get_dirname(path)))
    const usual = GLib.getenv("FONTCONFIG_FILE") || `${GLib.getenv("FONTCONFIG_PATH") || "/etc/fonts"}/fonts.conf`
    if (!folders.size || !usual.startsWith("/") || !exists(usual)) return {}
    const written = (path: string) => GLib.markup_escape_text(path, -1)
    const lines = [`<include>${written(usual)}</include>`, ...[...folders].map((path) => `<dir>${written(path)}</dir>`)]
    const file = `${CACHE_DIR}/fonts.conf`
    ensureDir(CACHE_DIR)
    return writeText(file, `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig>\n${lines.join("\n")}\n</fontconfig>\n`) ? { FONTCONFIG_FILE: file } : {}
}
