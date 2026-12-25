// Hardware controls: fans, temperatures, power profile and GPU mode. Everything is detected, and
// what isn't found is hidden.
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import AstalPowerProfiles from "gi://AstalPowerProfiles"
import { createBinding, createComputed, createState, createExternal } from "gnim"
import { whileOpen } from "../lib/popup"
import { settings } from "../lib/settings"
import { currentTool, runTool } from "../lib/tools"
import { SAFE_MODE, exists, isWritable, readText, sh, timeout, which, writeSysfs } from "../lib/util"

function listDir(dir: string): string[] {
    const names: string[] = []
    try {
        const en = Gio.File.new_for_path(dir).enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null)
        let info: Gio.FileInfo | null
        while ((info = en.next_file(null)) !== null) names.push(info.get_name())
    } catch {
        /* missing directory */
    }
    return names.sort()
}

const hwmons = listDir("/sys/class/hwmon").map((n) => {
    const dir = `/sys/class/hwmon/${n}`
    return { dir, name: readText(`${dir}/name`) ?? "" }
})
const findHwmon = (names: string[]) =>
    names.map((name) => hwmons.find((h) => h.name === name)?.dir).find((dir) => dir !== undefined) ?? null

function detectModel() {
    const name = readText("/sys/class/dmi/id/product_name") ?? ""
    const family = readText("/sys/class/dmi/id/product_family") ?? ""
    // Lenovo puts a part number in product_name and the real name in product_family
    const model = /^[A-Z0-9]{8,}$/.test(name) ? family : name
    return /^$|O\.E\.M|System Product|Default/i.test(model) ? "PC" : model.split(/ by |,| Gaming| Laptop/)[0].trim()
}

export const detectedModel = detectModel()
export const modelName = settings.hardware.name.get((n) => n || detectedModel)

// ----------------------------------------------------------------------------- fans
// Linux has no service for fans, so this is an extra: it only shows up when the driver's file can be
// written, which needs the udev rule from the README.
export type FanMode = "auto" | "max"

// These laptop drivers all use pwm1_enable = 0 for full speed and 2 for automatic.
const fanHwmon = findHwmon(["hp", "thinkpad", "asus"])
export const detectedFanPath =
    fanHwmon && exists(`${fanHwmon}/pwm1_enable`) ? `${fanHwmon}/pwm1_enable` : ""

/**
 * How a fan file is saved: "hwmon3" can be another chip after a restart, so those are kept as
 * "driver/file". Null when it isn't a file in /sys.
 */
export function fanFile(text: string): string | null {
    const typed = text.trim()
    if (/^\w+\/pwm\d+_enable$/.test(typed)) return findHwmon([typed.split("/")[0]]) ? typed : null
    const path = typed && Gio.File.new_for_path(typed).get_path()
    if (!path?.startsWith("/sys/") || !exists(path)) return null
    const chip = path.match(/\/(hwmon\d+)\/([^/]+)$/)
    const name = chip && readText(`/sys/class/hwmon/${chip[1]}/name`)
    return name ? `${name}/${chip[2]}` : path
}

const savedFan = settings.hardware.fanPath
if (/\/hwmon\d+\//.test(savedFan.peek())) savedFan.set(fanFile(savedFan.peek()) ?? "")

const pwmOf = (custom: string) => {
    const [driver, file] = custom.split("/")
    const dir = custom && !custom.startsWith("/") ? findHwmon([driver]) : null
    const path = dir ? `${dir}/${file}` : custom || detectedFanPath
    return path && exists(path) ? path : null
}
const pwm = () => pwmOf(settings.hardware.fanPath.peek())

export const hasFanControl = settings.hardware.fanPath.get((p) => isWritable(pwmOf(p) ?? ""))

const readFanMode = (): FanMode => {
    const path = pwm()
    return path && readText(path) === settings.hardware.fanMax.peek() ? "max" : "auto"
}
const [fanMode, setFanMode] = createState<FanMode>(readFanMode())
export { fanMode }

export function setFan(mode: FanMode) {
    const path = pwm()
    if (!path) return false
    const ok = writeSysfs(path, (mode === "max" ? settings.hardware.fanMax : settings.hardware.fanAuto).peek())
    if (ok) setFanMode(mode)
    if (mode === "max") keepMax()
    return ok
}

let keeping = false

/** Some HP firmware drops back to auto after ~2 min; re-assert max while it's selected. */
function keepMax() {
    if (keeping) return
    keeping = true
    GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 60, () => {
        keeping = fanMode.peek() === "max"
        if (keeping && readFanMode() !== "max") setFan("max")
        return keeping
    })
}
if (fanMode.peek() === "max") keepMax()

// ----------------------------------------------------------------------------- sensors
export type Sensors = { fans: number[]; cpu: number; gpu: number | null }

const rpmDir = fanHwmon ?? hwmons.find((h) => exists(`${h.dir}/fan1_input`))?.dir ?? null
const fanInputs = rpmDir ? listDir(rpmDir).filter((f) => /^fan\d+_input$/.test(f)).slice(0, 2).map((f) => `${rpmDir}/${f}`) : []

function findCpuSensor() {
    const dir = findHwmon(["coretemp", "k10temp", "zenpower", "cpu_thermal", "acpitz"])
    if (!dir) return null
    const labels = listDir(dir).filter((f) => /^temp\d+_label$/.test(f))
    const main = labels.find((f) => /^(Package|Tctl|Tdie)/.test(readText(`${dir}/${f}`) ?? ""))
    return `${dir}/${main ? main.replace("_label", "_input") : "temp1_input"}`
}
const cpuSensor = findCpuSensor()
const amdGpu = findHwmon(["amdgpu"])

const nvidiaPci =
    listDir("/sys/bus/pci/devices")
        .map((d) => `/sys/bus/pci/devices/${d}`)
        .find((d) => readText(`${d}/vendor`) === "0x10de" && readText(`${d}/class`)?.startsWith("0x03")) ?? null
const hasNvidiaSmi = nvidiaPci !== null && which("nvidia-smi")

export const fanCount = fanInputs.length
export const hasGpuSensor = hasNvidiaSmi || amdGpu !== null

const readNumber = (path: string | null) => (path ? Number(readText(path) ?? 0) : 0)

function readSensors(): Sensors {
    return {
        fans: fanInputs.map(readNumber),
        cpu: readNumber(cpuSensor) / 1000,
        gpu: !hasNvidiaSmi && amdGpu ? readNumber(`${amdGpu}/temp1_input`) / 1000 : null,
    }
}

/** Only true when the dGPU is already awake; we never wake it just to read a temperature. */
const nvidiaAwake = () => readText(`${nvidiaPci}/power/runtime_status`) === "active"

/** Polls sensors every 2s, but only while the sidebar is open. */
export const sensors = createExternal<Sensors>(readSensors(), (set) => {
    let alive = true
    const stop = whileOpen("sidebar", 2, async () => {
        const s = readSensors()
        if (hasNvidiaSmi && nvidiaAwake()) {
            const out = await sh([
                "nvidia-smi",
                "--query-gpu=temperature.gpu",
                "--format=csv,noheader,nounits",
            ])
            s.gpu = out ? Number(out) : null
        }
        if (alive) set(s)
    })
    return () => {
        alive = false
        stop()
    }
})

// ----------------------------------------------------------------------------- profiles
// Only through the org.freedesktop.UPower.PowerProfiles service, which power-profiles-daemon and
// tuned-ppd provide. It knows the hardware, so nothing here depends on the laptop.
export type PowerProfile = "power-saver" | "balanced" | "performance"

export const powerProfiles = AstalPowerProfiles.get_default()
export const powerProfile = createBinding(powerProfiles, "activeProfile")

/** What this PC supports; empty when the service isn't running. */
export const profileChoices = (powerProfiles.get_profiles() ?? []).map((p) => p.profile as PowerProfile)

/** Resolves to false when the system refused the change. */
export async function setPowerProfile(profile: PowerProfile): Promise<boolean> {
    if (SAFE_MODE || !profileChoices.includes(profile)) return SAFE_MODE
    powerProfiles.set_active_profile(profile)
    await new Promise<void>((done) => timeout(500, done))
    return powerProfiles.activeProfile === profile
}

// ----------------------------------------------------------------------------- gpu mode
export type GpuMode = "integrated" | "hybrid" | "nvidia" | ""

const [gpuMode, setGpuMode] = createState<GpuMode>("")
const [gpuPending, setGpuPending] = createState<GpuMode>("")
export { gpuMode, gpuPending }
/** False without a switchable GPU or a program that can switch it. */
export const canSwitchGpu = createComputed(() => gpuMode() !== "")

async function queryGpuMode(): Promise<GpuMode> {
    const tool = currentTool("gpu")?.id
    if (!nvidiaPci && tool !== "supergfxctl") return ""
    const out =
        tool === "envycontrol"
            ? await sh(["envycontrol", "--query"])
            : tool === "supergfxctl"
              ? (await sh(["supergfxctl", "-g"])).replace("AsusMuxDgpu", "nvidia")
              : ""
    const mode = out.trim().toLowerCase()
    return mode === "integrated" || mode === "hybrid" || mode === "nvidia" ? mode : ""
}

queryGpuMode().then(setGpuMode)

/** May ask for a password (polkit). A reboot is required afterwards. */
export async function switchGpuMode(mode: GpuMode) {
    if (SAFE_MODE || !mode || mode === (gpuPending.peek() || gpuMode.peek())) return
    const out = await runTool("gpu", { mode })
    if (out !== "" || (await queryGpuMode()) === mode) {
        setGpuPending(mode === gpuMode.peek() ? "" : mode)
    }
}
