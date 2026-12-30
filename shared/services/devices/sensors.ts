// Temperatures and fan speeds.
import { createExternal } from "gnim"
import { exists, readText, sh, which } from "../../lib/util"
import { whileOpen } from "../popups"
import { fanHwmon } from "./fans"
import { findHwmon, hwmons, listDir, nvidiaPci } from "./hardware"

type Sensors = { fans: number[]; cpu: number; gpu: number | null }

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

const hasNvidiaSmi = nvidiaPci !== null && which("nvidia-smi")

export const fanCount = fanInputs.length
export const hasGpuSensor = hasNvidiaSmi || amdGpu !== null

const readNumber = (path: string | null) => (path ? Number(readText(path) ?? 0) : 0)

/** In degrees, 0 without a sensor */
export const cpuTemperature = () => readNumber(cpuSensor) / 1000

function readSensors(): Sensors {
    return {
        fans: fanInputs.map(readNumber),
        cpu: cpuTemperature(),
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
