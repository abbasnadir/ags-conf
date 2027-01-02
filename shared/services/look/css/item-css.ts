// Colors and sizes of single bar items. Backgrounds are in surface-css.ts.
// Everything that is always the same belongs in styles/ instead.
import { parseHex } from "../../../lib/color"
import { clock } from "../../../settings/clock"
import { settings } from "../../../settings/options"

/** Colors picked for single bar items. Their widgets are named "item-<id>". */
export function itemCss() {
    const rules: string[] = []
    for (const [id, options] of Object.entries(settings.bar.items.peek())) {
        const name = `#item-${id.replace(/\W/g, "")}`
        const box = `${name}.bar-group, ${name}.bar-button, ${name}.active-window, ${name} .bar-group`
        const color = parseHex(String(options?.color ?? ""))
        const background = parseHex(String(options?.background ?? ""))
        if (color) rules.push(`${name}, ${name} label, ${name} .icon { color: ${color}; }`)
        if (background) rules.push(`${box} { background: ${background}; }`)
        else if (options?.background === "none") rules.push(`${box} { background: none; }`)
    }
    // The battery keeps the color of its charge.
    rules.push("#item-status .battery-indicator.colored label { color: inherit; }")
    rules.push(`#item-clock .clock-time { font-size: ${Number(clock.timeSize.peek())}px; font-weight: ${Number(clock.weight.peek())}; }`)
    rules.push(`#item-clock .clock-date { font-size: ${Number(clock.dateSize.peek())}px; }`)
    return rules.join("\n")
}
