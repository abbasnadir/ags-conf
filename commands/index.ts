// Answers `ags request <command>`, which is how Hyprland shortcuts and scripts talk to the shell.
// To add a command, put it in the file it fits in and mention it in help.ts.
import { deviceCommands } from "./devices"
import { HELP } from "./help"
import { lookCommands } from "./look"
import { powerCommands } from "./power"
import { windowCommands } from "./windows"

const commands = new Map(
    Object.entries({
        ...windowCommands,
        ...powerCommands,
        ...deviceCommands,
        ...lookCommands,
    }),
)

export function handleCommand([name, ...args]: string[]): string {
    try {
        const command = commands.get(name)
        return command ? (command(...args) ?? "ok") : HELP
    } catch (e) {
        return `error: ${e}`
    }
}
