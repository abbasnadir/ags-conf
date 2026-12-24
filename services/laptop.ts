// HP Victus/Omen controls: fans via hp-wmi hwmon, platform profile, GPU mode, temps.
// Writing pwm1_enable / platform profile needs the udev rule in system/ (see README).
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import AstalPowerProfiles from "gi://AstalPowerProfiles"
import { createState, createExternal } from "gnim"
import { popupOpen } from "../lib/popup"
import { SAFE_MODE, exists, isWritable, readText, sh, writeSysfs } from "../lib/util"

function findHwmon(name: string): string | null {
    const base = "/sys/class/hwmon"
    try {
        const en = Gio.File.new_for_path(base).enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null)
        let info: Gio.FileInfo | null
        while ((info = en.next_file(null)) !== null) {
            const dir = `${base}/${info.get_name()}`
            if (readText(`${dir}/name`) === name) return dir
        }
    } catch {
        /* ignore */
    }
    return null
}

const hpHwmon = findHwmon("hp")
const coretemp = findHwmon("coretemp")
const acpitz = findHwmon("acpitz")
const PWM = hpHwmon ? `${hpHwmon}/pwm1_enable` : null
const PROFILE_DIR = "/sys/class/platform-profile/platform-profile-0"
const PROFILE = exists(`${PROFILE_DIR}/profile`) ? `${PROFILE_DIR}/profile` : "/sys/firmware/acpi/platform_profile"
const NVIDIA_PCI = "/sys/bus/pci/devices/0000:01:00.0"

export const hasFanControl = PWM !== null

// ----------------------------------------------------------------------------- fans
export type FanMode = "auto" | "max"

const [fanMode, setFanMode] = createState<FanMode>(readText(PWM ?? "") === "0" ? "max" : "auto")
export { fanMode }

export function fanWritable() {
    return PWM !== null && isWritable(PWM)
}

export function setFan(mode: FanMode) {
    if (!PWM) return false
    const ok = writeSysfs(PWM, mode === "max" ? "0" : "2")
    if (ok) setFanMode(mode)
    return ok
}

// Some HP firmware drops back to auto after ~2 min; re-assert max while it's selected.
GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 60, () => {
    if (PWM && fanMode.peek() === "max" && readText(PWM) !== "0") writeSysfs(PWM, "0")
    return GLib.SOURCE_CONTINUE
})

export type Sensors = { fan1: number; fan2: number; cpu: number; board: number; gpu: number | null }

function readSensors(): Sensors {
    const n = (p: string | null) => (p ? Number(readText(p) ?? 0) : 0)
    let cpu = 0
    if (coretemp) {
        for (let i = 1; i <= 2; i++) {
            if (readText(`${coretemp}/temp${i}_label`)?.startsWith("Package")) {
                cpu = n(`${coretemp}/temp${i}_input`) / 1000
                break
            }
        }
    }
    return {
        fan1: n(hpHwmon && `${hpHwmon}/fan1_input`),
        fan2: n(hpHwmon && `${hpHwmon}/fan2_input`),
        cpu,
        board: n(acpitz && `${acpitz}/temp1_input`) / 1000,
        gpu: null,
    }
}

/** Only true when the dGPU is already awake; we never wake it just to read a temperature. */
export function dgpuActive() {
    return readText(`${NVIDIA_PCI}/power/runtime_status`) === "active"
}

/** Polls sensors every 2s, but only while the sidebar is open. */
export const sensors = createExternal<Sensors>(readSensors(), (set) => {
    let alive = true
    const open = popupOpen("sidebar")
    const tick = async () => {
        if (!open.peek()) return
        const s = readSensors()
        if (dgpuActive()) {
            const out = await sh([
                "nvidia-smi",
                "--query-gpu=temperature.gpu",
                "--format=csv,noheader,nounits",
            ])
            s.gpu = out ? Number(out) : null
        }
        if (alive) set(s)
    }
    const unsubscribe = open.subscribe(() => void tick())
    const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
        tick()
        return GLib.SOURCE_CONTINUE
    })
    return () => {
        alive = false
        unsubscribe()
        GLib.source_remove(id)
    }
})

// ----------------------------------------------------------------------------- profiles
export const powerProfiles = AstalPowerProfiles.get_default()

export type PlatformProfile = "cool" | "quiet" | "balanced" | "performance" | string

const [platformProfile, setPlatformProfile] = createState<PlatformProfile>(readText(PROFILE) ?? "")
export { platformProfile }

export const platformChoices = (readText(`${PROFILE_DIR}/choices`) ?? readText("/sys/firmware/acpi/platform_profile_choices") ?? "")
    .split(/\s+/)
    .filter(Boolean)

powerProfiles.connect("notify::active-profile", () => {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
        setPlatformProfile(readText(PROFILE) ?? "")
        return GLib.SOURCE_REMOVE
    })
})

export function platformWritable() {
    return isWritable(PROFILE)
}

/** HP's "cool" profile isn't exposed by power-profiles-daemon, so write it directly. */
export function setPlatformProfileDirect(profile: PlatformProfile) {
    if (writeSysfs(PROFILE, profile)) {
        setPlatformProfile(profile)
        return true
    }
    return false
}

export function setPowerProfile(profile: "power-saver" | "balanced" | "performance") {
    if (!SAFE_MODE) powerProfiles.set_active_profile(profile)
}

// ----------------------------------------------------------------------------- gpu mode
export type GpuMode = "integrated" | "hybrid" | "nvidia" | ""

const [gpuMode, setGpuMode] = createState<GpuMode>("")
const [gpuPending, setGpuPending] = createState<GpuMode>("")
export { gpuMode, gpuPending }

sh(["envycontrol", "--query"]).then((out) => setGpuMode(out.trim() as GpuMode))

/** Uses pkexec (polkit agent prompt). A reboot is required afterwards. */
export async function switchGpuMode(mode: GpuMode) {
    if (SAFE_MODE || !mode || mode === (gpuPending.peek() || gpuMode.peek())) return
    const out = await sh(["pkexec", "envycontrol", "-s", mode])
    if (out !== "" || (await sh(["envycontrol", "--query"])).trim() === mode) {
        setGpuPending(mode === gpuMode.peek() ? "" : mode)
    }
}
