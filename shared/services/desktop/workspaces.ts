// Names, icons and looks of workspaces, plus adding and removing magic (special) ones.
// A workspace is referred to by its number as a string, or by "special:<name>".
import { createComputed, Accessor } from "gnim"
import { dsp, hstate } from "../../lib/hyprland"
import { settings } from "../../settings/options"
import { Option } from "../../settings/store"
import { SpecialWorkspace, WorkspaceLook } from "../../settings/types"

const specials = settings.bar.specialWorkspaces
const isSpecial = (ref: string) => ref.startsWith("special:")
const specialName = (ref: string) => ref.slice("special:".length)

function lookOf(ref: string): WorkspaceLook {
    return (
        (isSpecial(ref)
            ? specials().find((w) => w.name === specialName(ref))
            : settings.workspaces()[ref]) ?? {}
    )
}

/** Reactive look of one workspace. */
export const workspaceLook = (ref: string) => createComputed(() => lookOf(ref))

export function workspaceTitle(ref: string, look: WorkspaceLook) {
    return look.label || (isSpecial(ref) ? specialName(ref) : `Workspace ${ref}`)
}

/** One property of the workspace `ref` points at, for use in the settings rows. */
export function lookField<K extends keyof WorkspaceLook>(
    ref: Accessor<string>,
    prop: K,
    fallback: NonNullable<WorkspaceLook[K]>,
): Option<NonNullable<WorkspaceLook[K]>> {
    type T = NonNullable<WorkspaceLook[K]>
    const get = createComputed(() => (lookOf(ref())[prop] ?? fallback) as T)
    const option = (() => get()) as Option<T>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value) => {
        const target = ref.peek()
        const next = value === fallback ? undefined : value
        if (isSpecial(target)) {
            const name = specialName(target)
            specials.set(specials.peek().map((w) => (w.name === name ? { ...w, [prop]: next } : w)))
        } else {
            const all = settings.workspaces.peek()
            settings.workspaces.set({ ...all, [target]: { ...all[target], [prop]: next } })
        }
    }
    return option
}

/** Whether a numbered workspace is always in the bar. */
export const isPinned = (id: number) =>
    settings.workspaces()[id]?.pinned ?? (settings.bar.showEmpty() && id <= settings.bar.minWorkspaces())

/** The same as an option, for every place that shows or changes it. */
export function pinnedOption(ref: Accessor<string>): Option<boolean> {
    const get = createComputed(() => isPinned(Number(ref())))
    const option = (() => get()) as Option<boolean>
    option.get = get
    option.peek = () => get.peek()
    option.set = (pinned) => {
        const all = settings.workspaces.peek()
        settings.workspaces.set({ ...all, [ref.peek()]: { ...all[ref.peek()], pinned } })
    }
    return option
}

/** Returns the new workspace's reference. */
export function addSpecial(label: string): string {
    const base = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "magic"
    const taken = new Set(specials.peek().map((w) => w.name))
    let name = base
    for (let i = 2; taken.has(name); i++) name = `${base}-${i}`
    const ws: SpecialWorkspace = { name, label, icon: "auto_awesome" }
    specials.set([...specials.peek(), ws])
    return `special:${name}`
}

/** Windows that are still inside move to the current workspace, or they'd be out of reach. */
export async function removeSpecial(ref: string) {
    const { clients, monitors } = hstate.peek()
    const target = (monitors.find((m) => m.focused) ?? monitors[0])?.activeWorkspace.id
    if (target !== undefined) {
        for (const c of clients) if (c.workspace.name === ref) await dsp.moveWindow(c.address, target)
    }
    specials.set(specials.peek().filter((w) => `special:${w.name}` !== ref))
}

/** Puts the magic workspaces in this order. */
export function sortSpecials(refs: string[]) {
    const place = (w: SpecialWorkspace) => refs.indexOf(`special:${w.name}`)
    specials.set([...specials.peek()].sort((a, b) => place(a) - place(b)))
}
