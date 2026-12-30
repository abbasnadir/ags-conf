// The examples in Customize > Custom CSS. Each one is a style in examples/, and its first comment says what it does.
import battery from "inline:./examples/level-bar.css"
import clock from "inline:./examples/hand-clock.css"
import neon from "inline:./examples/neon-bar.css"
import poster from "inline:./examples/poster.css"
import record from "inline:./examples/record-player.css"
import rings from "inline:./examples/rings.css"

export type Example = { title: string; text: string; css: string }

const example = (title: string, css: string): Example => ({ title, css, text: css.match(/\/\*\s*([^]*?)\s*\*\//)?.[1] ?? "" })

export const EXAMPLES: Example[] = [
    example("Clock with hands", clock),
    example("Record player", record),
    example("System rings", rings),
    example("Time as a poster", poster),
    example("Bar that fills up", battery),
    example("Neon bar", neon),
]
