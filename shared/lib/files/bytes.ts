// Reading and writing files that aren't text, and looking into their bytes.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { writeText } from "../util"

export const readBytes = (path: string) =>
    new Promise<Uint8Array>((resolve, reject) =>
        Gio.File.new_for_path(path).load_contents_async(null, (file, res) => {
            try {
                resolve(file!.load_contents_finish(res)[1])
            } catch (e) {
                reject(e)
            }
        }),
    )

export const writeBytes = (path: string, data: Uint8Array) =>
    new Promise<void>((resolve, reject) => {
        // GIO never answers when there is nothing to write, such as for a style that is still empty.
        if (!data.length) return writeText(path, "") ? resolve() : reject(new Error(`${path} can't be written`))
        Gio.File.new_for_path(path).replace_contents_bytes_async(new GLib.Bytes(data), null, false, Gio.FileCreateFlags.NONE, null, (file, res) => {
            try {
                file!.replace_contents_finish(res)
                resolve()
            } catch (e) {
                reject(e)
            }
        })
    })

/** One letter for each byte, for names and marks inside of a file */
export const textAt = (data: Uint8Array, at: number, length: number) => String.fromCharCode(...data.subarray(at, at + length))

export const viewOf = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength)
