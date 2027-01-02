// Lets the bar, the sidebar and the services open the lock screen and the AI chat without importing
// them. Both windows register themselves here at startup. Popups don't need this, they are opened
// by name with openPopup().
import { createState } from "gnim"

type Actions = { lock(): void; previewLock(): void; showAi(): void; toggleAi(): void; addTheme(file: string): void; saveLook(): void }

const actions: Partial<Actions> = {}

export const registerWindow = (own: Partial<Actions>) => void Object.assign(actions, own)

function run<K extends keyof Actions>(name: K, ...args: Parameters<Actions[K]>) {
    const action = actions[name] as ((...args: Parameters<Actions[K]>) => void) | undefined
    if (action) action(...args)
    else console.error(`"${name}" was called before its window was loaded, see app.tsx`)
}

export const lock = () => run("lock")
/** Shows the lock screen without locking */
export const previewLock = () => run("previewLock")
export const showAi = () => run("showAi")
export const toggleAi = () => run("toggleAi")
/** Unpacks a file from somebody else, and asks before it uses what is in it */
export const addTheme = (file: string) => run("addTheme", file)
/** Saves what you changed in the theme that you use, in the Customize window */
export const saveLook = () => run("saveLook")

export const [locked, setLocked] = createState(false)
