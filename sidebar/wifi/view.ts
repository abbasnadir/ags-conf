// Which screen of the network page is open.
import { createState } from "gnim"

/** "list" = networks around, "saved" = saved connections, or the id of one of them */
const [view, setView] = createState("list")
export { view }

let before = "list"

export function openView(next: string) {
    before = view.peek()
    setView(next)
}

export const resetView = () => setView("list")

/** Goes back one screen. */
export function closeView() {
    setView(view.peek() === "saved" ? "list" : before)
    before = "list"
}
