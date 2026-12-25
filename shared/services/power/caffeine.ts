// Keeps the PC awake while it is on.
import { createState } from "gnim"
import { inhibit, release } from "../../lib/logind"

let inhibitFd = -1
const [caffeine, setCaffeine] = createState(false)
export { caffeine }

/** Also stops the idle times of the Power page, see services/idle.ts. */
export function setCaffeineEnabled(on: boolean) {
    if (on === caffeine.peek()) return
    release(inhibitFd)
    inhibitFd = on ? inhibit("idle", "Caffeine", "block") : -1
    setCaffeine(on)
}
