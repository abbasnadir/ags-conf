// Switching between the built-in and the dedicated GPU.
import { createState, createComputed } from "gnim"
import { currentTool, runTool } from "../../lib/tools"
import { SAFE_MODE, sh } from "../../lib/util"
import { nvidiaPci } from "./hardware"

export type GpuMode = "integrated" | "hybrid" | "nvidia" | ""

const [gpuMode, setGpuMode] = createState<GpuMode>("")
export { gpuMode }
const [gpuPending, setGpuPending] = createState<GpuMode>("")
export { gpuPending }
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
