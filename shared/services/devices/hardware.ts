// What this PC is made of: model name, sensor chips and NVIDIA GPU. What isn't found is hidden.
import Gio from "gi://Gio"
import { readText } from "../../lib/util"
import { settings } from "../../settings/options"

export function listDir(dir: string): string[] {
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

export const hwmons = listDir("/sys/class/hwmon").map((n) => {
    const dir = `/sys/class/hwmon/${n}`
    return { dir, name: readText(`${dir}/name`) ?? "" }
})
export const findHwmon = (names: string[]) =>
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

export const nvidiaPci =
    listDir("/sys/bus/pci/devices")
        .map((d) => `/sys/bus/pci/devices/${d}`)
        .find((d) => readText(`${d}/vendor`) === "0x10de" && readText(`${d}/class`)?.startsWith("0x03")) ?? null
