// How long the PC has been on, for the sidebar.
import { createState } from "gnim"
import { readText } from "../../lib/util"
import { whileOpen } from "../popups"

const [uptime, setUptime] = createState("")
export { uptime }
function updateUptime() {
    const secs = Number((readText("/proc/uptime") ?? "0").split(" ")[0])
    const h = Math.floor(secs / 3600)
    const m = Math.floor((secs % 3600) / 60)
    setUptime(h > 0 ? `${h}h ${m}m` : `${m}m`)
}
whileOpen("sidebar", 60, updateUptime)
