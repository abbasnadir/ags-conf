// Names, icons and looks of workspaces, plus adding and removing magic (special) ones.
// A workspace is referred to by its number as a string, by "name:<name>", or by "special:<name>" for magic ones.
import { createComputed, createState, Accessor } from "gnim"
import { dsp, HState, hstate, refOf } from "../../lib/hyprland"
import { oneLine } from "../../lib/outside-text"
import { settings } from "../../settings/options"
import { Option } from "../../settings/store"
import { SpecialWorkspace, WorkspaceKeys, WorkspaceLook } from "../../settings/types"

const specials = settings.bar.specialWorkspaces
const isSpecial = (ref: string) => ref.startsWith("special:")
const specialName = (ref: string) => ref.slice("special:".length)

type Look = WorkspaceLook & WorkspaceKeys

export function lookOf(ref: string): Look {
    return (
        (isSpecial(ref)
            ? specials().find((w) => w.name === specialName(ref))
            : { ...settings.workspaces()[ref], ...settings.workspaceKeys()[ref] }) ?? {}
    )
}

/** Reactive look of one workspace. */
export const workspaceLook = (ref: string) => createComputed(() => lookOf(ref))

const isNumber = (ref: string) => /^\d+$/.test(ref)

/** Names given in Hyprland, such as `default_name` for a numbered workspace */
const [givenNames, setGivenNames] = createState<Record<string, string>>({})
hstate.subscribe(() => {
    const plain = (ref: string) => ref.replace(/^name:/, "")
    const all = hstate.peek().workspaces.map((w) => [refOf(w), w.name] as const)
    const next = Object.fromEntries(all.filter(([ref, name]) => !isSpecial(ref) && name && name !== plain(ref)))
    // Windows change all the time, names hardly ever.
    if (JSON.stringify(next) !== JSON.stringify(givenNames.peek())) setGivenNames(next)
})

/** What a workspace is called when it has no name in Customize: its number, or its name in Hyprland */
export const shortName = (ref: string) => oneLine(givenNames()[ref] ?? ref.replace(/^(name|special):/, ""))

export function workspaceTitle(ref: string, look: WorkspaceLook) {
    const name = shortName(ref)
    return look.label || (name === ref ? `Workspace ${ref}` : name)
}

export function setLook<K extends keyof Look>(ref: string, prop: K, value: Look[K]) {
    if (isSpecial(ref)) {
        const name = specialName(ref)
        specials.set(specials.peek().map((w) => (w.name === name ? { ...w, [prop]: value } : w)))
    } else {
        const option = (prop === "key" || prop === "moveKey" ? settings.workspaceKeys : settings.workspaces) as Option<Record<string, Look>>
        const all = option.peek()
        option.set({ ...all, [ref]: { ...all[ref], [prop]: value } })
    }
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
    option.set = (value) => setLook(ref.peek(), prop, value === fallback ? undefined : value)
    return option
}

/** Without doubles, numbers first and then names */
export const sorted = (refs: string[]) =>
    [...new Set(refs)].sort((a, b) => Number(isNumber(b)) - Number(isNumber(a)) || a.localeCompare(b, undefined, { numeric: true }))

/** The workspaces that have windows, are on a screen, or always exist. Magic ones aren't among them. */
export function usedWorkspaces(s: HState): string[] {
    const all = [...s.clients.map((c) => c.workspace), ...s.monitors.map((m) => m.activeWorkspace), ...s.workspaces.filter((w) => w.ispersistent)]
    // A screen that was just plugged in has none yet.
    return sorted(all.filter((w) => w.name).map(refOf).filter((ref) => !isSpecial(ref)))
}

/** The first number that isn't taken. */
export function nextWorkspace(taken: string[]): string {
    let id = 1
    while (taken.includes(String(id))) id++
    return String(id)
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

/** Puts a magic workspace that only exists in hyprland.lua into the bar. */
export const showSpecial = (ref: string) =>
    specials.set([...specials.peek(), { name: specialName(ref), label: specialName(ref), icon: "auto_awesome" }])

/** Windows that are still inside move to the current workspace, or they'd be out of reach. */
export async function removeSpecial(ref: string) {
    const { clients, monitors } = hstate.peek()
    const target = (monitors.find((m) => m.focused) ?? monitors[0])?.activeWorkspace
    if (target) {
        for (const c of clients) if (c.workspace.name === ref) await dsp.moveWindow(c.address, refOf(target))
    }
    specials.set(specials.peek().filter((w) => `special:${w.name}` !== ref))
}

/** Puts the magic workspaces in this order. */
export function sortSpecials(refs: string[]) {
    const place = (w: SpecialWorkspace) => refs.indexOf(`special:${w.name}`)
    specials.set([...specials.peek()].sort((a, b) => place(a) - place(b)))
}
