// The pictures that the CSS of a theme draws, such as moss in a bar, and the ones that were picked instead of them in Customize.
// Those next to the bars have more options, see decor.ts.
import GdkPixbuf from "gi://GdkPixbuf"
import GLib from "gi://GLib"
import { cssUrl, isPicture, localPath, scaledImage } from "../../../lib/pictures/image"
import { settings } from "../../../settings/options"

/** `name` is what theme.swapped calls it, and `selectors` are the parts that it's on. */
export type CssPicture = { name: string; path: string; selectors: string[] }

const RULE = /([^{};]+)\{([^{}]*)\}/g
const ADDRESS = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]*))\s*\)/g
/** In place of a deleted one. Lists of backgrounds need as many pictures as before. */
const NOTHING = "linear-gradient(transparent, transparent)"

const isNextToBar = (selectors: string) => selectors.split(",").every((s) => /\.decor-(left|center|right)\b/.test(s) && /\.part-[1-6]\b/.test(s))
const pathIn = (address: string[]) => localPath(address.find(Boolean))

export function picturesInCss(css: string): CssPicture[] {
    const found = new Map<string, CssPicture>()
    for (const [, selectors, body] of css.replace(/\/\*[^]*?\*\//g, "").matchAll(RULE)) {
        if (isNextToBar(selectors)) continue
        for (const [, ...address] of body.matchAll(ADDRESS)) {
            const path = pathIn(address)
            if (!path) continue
            const known = found.get(path) ?? { name: GLib.path_get_basename(path), path, selectors: [] }
            found.set(path, { ...known, selectors: [...new Set([...known.selectors, ...selectors.split(",").map((s) => s.trim())])] })
        }
    }
    return [...found.values()]
}

/** Puts the picked ones in. They are as big as the one before at most, because many styles don't give a size. `files` gets their addresses. */
export function withSwaps(css: string, files: string[]): string {
    const swapped = settings.theme.swapped.peek()
    if (!Object.keys(swapped).length) return css
    return css.replace(RULE, (rule, selectors: string) =>
        isNextToBar(selectors)
            ? rule
            : rule.replace(ADDRESS, (all, ...address: string[]) => {
                  const path = pathIn(address.slice(0, 3))
                  const swap = path ? swapped[GLib.path_get_basename(path)] : undefined
                  if (swap?.hidden) return NOTHING
                  if (!swap?.image || !isPicture(swap.image)) return all
                  const [, width, height] = GdkPixbuf.Pixbuf.get_file_info(path!)
                  const image = width && height ? scaledImage(swap.image, width, height) : swap.image
                  files.push(GLib.filename_to_uri(image, null))
                  return cssUrl(image)
              }),
    )
}
