// Talks to greetd, which checks passwords and starts desktops: man greetd-ipc
import Gio from "gi://Gio"
import GLib from "gi://GLib"

export type Reply =
    | { type: "success" }
    | { type: "error"; error_type: "auth_error" | "error"; description: string }
    | { type: "auth_message"; auth_message_type: "visible" | "secret" | "info" | "error"; auth_message: string }

type Request =
    | { type: "create_session"; username: string }
    | { type: "post_auth_message_response"; response?: string }
    | { type: "start_session"; cmd: string[]; env: string[] }
    | { type: "cancel_session" }

let connection: Gio.SocketConnection | null = null

function connect() {
    if (connection) return connection
    const path = GLib.getenv("GREETD_SOCK")
    if (!path) throw new Error("GREETD_SOCK is not set, greetd has to start this")
    connection = new Gio.SocketClient().connect(Gio.UnixSocketAddress.new(path), null)
    return connection
}

function read(from: Gio.InputStream, length: number): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
        const all = new Uint8Array(length)
        let have = 0
        const next = () =>
            from.read_bytes_async(length - have, GLib.PRIORITY_DEFAULT, null, (_, res) => {
                try {
                    const part = from.read_bytes_finish(res).toArray()
                    if (part.length === 0) throw new Error("greetd closed the connection")
                    all.set(part, have)
                    have += part.length
                    if (have < length) next()
                    else resolve(all)
                } catch (e) {
                    reject(e)
                }
            })
        next()
    })
}

/** Every message is its length as a 32 bit number, then JSON. */
export async function ask(request: Request): Promise<Reply> {
    try {
        const stream = connect()
        const body = new TextEncoder().encode(JSON.stringify(request))
        const message = new Uint8Array(4 + body.length)
        message.set(new Uint8Array(new Uint32Array([body.length]).buffer))
        message.set(body, 4)
        stream.get_output_stream().write_all(message, null)
        const input = stream.get_input_stream()
        const [length] = new Uint32Array((await read(input, 4)).buffer)
        return JSON.parse(new TextDecoder().decode(await read(input, length)))
    } catch (e) {
        connection = null
        throw e
    }
}
