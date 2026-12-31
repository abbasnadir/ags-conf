// The examples in Customize > Theme editor. Each one is a style in examples/, and its first comment says what it does.
import battery from "inline:./examples/battery-bar.css"
import clock from "inline:./examples/hand-clock.css"
import level from "inline:./examples/level-bar.css"
import neon from "inline:./examples/neon-bar.css"

export type Example = { title: string; text: string; css: string; isClock?: boolean }

const example = (title: string, css: string): Example => ({ title, css, text: css.match(/\/\*\s*([^]*?)\s*\*\//)?.[1] ?? "" })

export const EXAMPLES: Example[] = [
    { ...example("Clock with hands", clock), isClock: true },
    example("Battery bar", battery),
    example("Bar that fills up", level),
    example("Neon bar", neon),
]
