// Who can log in, and what they chose the last time.
import GLib from "gi://GLib"
import { isPicture } from "../../../shared/lib/pictures/image"
import { readText, sh, writeText } from "../../../shared/lib/util"
import { systemFace } from "../user"

export type User = { id: string; name: string; face: string }

/** Pictures that the shell copied, see shared/services/look/login-look.ts */
const FACES = `${GLib.get_user_config_dir()}/faces`

/** People, not the accounts of services */
export async function findUsers(): Promise<User[]> {
    const lines = (await sh(["getent", "passwd"])).split("\n").map((l) => l.split(":"))
    return lines
        .filter(([id, , uid, , , , shell]) => id && Number(uid) >= 1000 && Number(uid) < 60514 && !/(nologin|false)$/.test(shell ?? ""))
        .map(([id, , , , info]) => ({
            id,
            name: info?.split(",")[0] || id,
            face: [`${FACES}/${id}`, systemFace(id)].find(isPicture) ?? "",
        }))
}

const LAST = `${GLib.get_home_dir()}/last.json`

/** The last user, and the last desktop of each user */
type Last = { user?: string; desktops?: Record<string, string> }

export function readLast(): Last {
    try {
        return JSON.parse(readText(LAST) ?? "{}") ?? {}
    } catch {
        return {}
    }
}

export const saveLast = (last: Last) => writeText(LAST, JSON.stringify(last))

/** What was chosen on the lock screen when logging out, see chooseDesktop() in shared/services/look/login-look.ts */
export function readNext(): { user?: string; desktop?: string } {
    try {
        const next = JSON.parse(readText(`${GLib.get_user_config_dir()}/next.json`) ?? "{}") ?? {}
        return Date.now() - next.time < 10 * 60_000 ? next : {}
    } catch {
        return {}
    }
}
