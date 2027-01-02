// Uses every control on the screens of the Customize window. Each page is an area of its own, so that they can run at the same time.
import { Gtk } from "ags/gtk4"
import { closePopup, openPopup, popupOpen } from "../shared/services/popups"
import { savedCommands } from "../shared/settings/commands"
import { resetOptions } from "../shared/settings/store"
import { detailOf, goTo, page } from "../windows/settings/nav"
import { closeOffer } from "../windows/settings/Offer"
import { barScreens } from "../windows/settings/pages/bar/BarPage"
import { sidebarScreens } from "../windows/settings/pages/sidebar/parts"
import { refuseTheme } from "../windows/settings/pages/theme/own-themes"
import { themeScreens } from "../windows/settings/pages/theme/ThemePage"
import { windowScreens } from "../windows/settings/pages/windows/screens"
import { all, equal, ok, press, sleep, test, textsIn, until, windowOf } from "./lib"
import { crawl, pickFile } from "./screens"

export const here = () => [page.peek(), detailOf(page.peek()).peek()].filter(Boolean).join("/")
const PAGES = ["home", "theme", "lock", "bar", "sidebar", "windows", "workspaces", "shortcuts", "power", "system"]
export const SCREENS = [
    ...PAGES,
    ...barScreens.map((s) => `bar/${s}`),
    ...sidebarScreens.map((s) => `sidebar/${s}`),
    ...windowScreens.map((s) => `windows/${s}`),
    ...themeScreens.map((s) => `theme/${s}`),
]

export const open = () => popupOpen("settings").peek() || openPopup("settings")

/** A question or a choice lies above everything else. */
export function front(): Gtk.Widget {
    const win = windowOf("settings")
    const above = all(win, Gtk.Box, (w) => w.get_mapped() && (w.has_css_class("web-question-shade") || w.has_css_class("question")))
    return above[0] ?? win
}

const isInside = (w: Gtk.Widget, style: string) => {
    for (let at: Gtk.Widget | null = w; at; at = at.get_parent()) if (at.has_css_class(style)) return true
    return false
}

/** What the line at the bottom of the window said last */
export const told = () => all(windowOf("settings"), Gtk.Label, (l) => l.has_css_class("settings-told"))[0]?.label ?? ""
export const untilTold = (text: string) => until(() => told().includes(text), () => `it didn't say “${text}” but “${told()}”`)

/** Answers a question */
export async function choose(text: string) {
    await until(() => front() !== windowOf("settings") && textsIn(front()).includes(text), () => `no question with “${text}”, only ${textsIn(front()).join(" | ").slice(0, 200)}`)
    press(front(), text)
}

/** Chooses a file for the Customize window, which comes back after that */
export async function pickFor(path: string | null) {
    await pickFile(path)
    await until(() => popupOpen("settings").peek(), "the Customize window didn't come back")
    await sleep(100)
}

const fail = (why: string): never => {
    throw new Error(why)
}

/** A row by its title, to look for buttons in it */
export const row = (title: string) =>
    all(windowOf("settings"), Gtk.Widget, (w) => w.get_mapped() && w.has_css_class("settings-row") && textsIn(w).includes(title)).at(-1) ??
    fail(`there is no row “${title}” on ${here()}`)

/** Tests for every control on these screens */
export function useScreens(isWanted: (path: string) => boolean) {
    for (const path of SCREENS.filter(isWanted)) {
        test(`every control on ${path}`, async () => {
            closeOffer()
            refuseTheme()
            const { used, idle } = await crawl({
                root: () => {
                    open()
                    if (here() !== path && front() === windowOf("settings")) goTo(path)
                    return front()
                },
                // They lead away from the screen, and the line above it has tests of its own in look.ts.
                skip: (name, w) => ["settings-tab", "settings-search", "changes-bar", "tile"].some((style) => isInside(w, style)) || /\/ (Close|Back)$/.test(name),
                most: 160,
            })
            closeOffer()
            refuseTheme()
            savedCommands.set({})
            resetOptions("")
            await sleep(100)
            ok(used > 0, "there was nothing to use")
            equal(idle, [], "these changed nothing")
        })
    }
    test("closes", async () => {
        closePopup("settings")
        await sleep(500)
        equal(windowOf("settings").visible, false)
    })
}
