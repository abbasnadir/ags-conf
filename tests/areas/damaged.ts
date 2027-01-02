// Damaged files: what can be used is, nothing gets lost, and you hear about it. See tests/pc/areas/damaged.sh.
import { CONFIG_DIR, exists, readText, sh, STATE_DIR } from "../../shared/lib/util"
import { mistakes } from "../../shared/lib/files/own-file"
import { notifications } from "../../shared/services/desktop/notifications"
import { settings } from "../../shared/settings/options"
import { area, equal, has, mayLog, ok, sleep, test, until } from "../lib"

const told = (file: string) => notifications.peek().filter((n) => n.summary === `There is a mistake in ${file}`).map((n) => n.body).join("\n")

area("damaged", () => {
    test("settings.json comes back from its backup, without what doesn't fit", async () => {
        equal([settings.bar.height.peek(), settings.theme.barOpacity.peek(), settings.bar.style.peek()], [60, 0.4, "full"])
        has(readText(`${CONFIG_DIR}/settings.json.broken`), "61, oops")
        await until(() => told("settings.json").includes("version from before"), () => told("settings.json"))
        has(told("settings.json"), "theme.barOpacity, bar.style")
        equal(JSON.parse(readText(`${CONFIG_DIR}/settings.json`)!), { "bar.height": 60 })
    })

    test("files that are yours do too", () => {
        equal([settings.shortcuts.peek(), settings.workspaceKeys.peek(), settings.hyprKeysFirst.peek()], [{}, {}, ["SUPER + A"]])
        has(readText(`${STATE_DIR}/shortcuts.json.broken`), '"shortcuts": 5')
        equal(JSON.parse(readText(`${STATE_DIR}/shortcuts.json`)!), { "shortcuts.hyprlandFirst": ["SUPER + A"] })
        equal(settings.ai.provider.peek(), "gemini")
        has(readText(`${STATE_DIR}/ai.json.broken`), "nothing of this")
        equal(settings.todo.peek().map((t) => t.text), ["Water the plants"])
        equal(readText(`${STATE_DIR}/tasks.json.broken`), "[{]")
        has(told("shortcuts.json"), "workspaces.keys")
        has(told("ai.json"), "the defaults")
        has(told("tasks.json"), "version from before")
        equal(mistakes.peek().length, 5)
    })

    test("a file that can't be saved doesn't lose the others", async () => {
        mayLog("writeText(")
        const failed = () => notifications.peek().some((n) => n.summary === "Your settings can't be saved")
        await sh(["mkdir", "-p", `${STATE_DIR}/ai.json/x`])
        settings.ai.provider.set("ollama")
        settings.bar.height.set(44)
        await until(failed)
        await sleep(300)
        has(readText(`${CONFIG_DIR}/settings.json`), "44")
        await sh(["rm", "-r", `${STATE_DIR}/ai.json`])
        settings.ai.provider.set("openai")
        await until(() => readText(`${STATE_DIR}/ai.json`)?.includes("openai"), "it isn't saved afterwards")
        ok(exists(`${STATE_DIR}/ai.json.bak`))
    })
})
