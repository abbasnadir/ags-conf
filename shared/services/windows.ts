// Lets the bar, the sidebar and the services open the lock screen and the AI chat without importing
// them. Both windows register themselves here at startup. Popups don't need this, they are opened
// by name with openPopup().
import { createState } from "gnim"

type Actions = { lock(): void; previewLock(): void; showAi(): void; toggleAi(): void }

const actions: Partial<Actions> = {}

export const registerWindow = (own: Partial<Actions>) => void Object.assign(actions, own)

function run(name: keyof Actions) {
    const action = actions[name]
    if (action) action()
    else console.error(`"${name}" was called before its window was loaded, see app.tsx`)
}

export const lock = () => run("lock")
/** Shows the lock screen without locking */
export const previewLock = () => run("previewLock")
export const showAi = () => run("showAi")
export const toggleAi = () => run("toggleAi")

export const [locked, setLocked] = createState(false)
