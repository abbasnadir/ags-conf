// Name and picture of whoever is logged in.
import GLib from "gi://GLib"
import { isPicture } from "../../shared/lib/pictures/image"
import { settings } from "../../shared/settings/options"

const userName = GLib.get_user_name()

export function realName() {
    const name = GLib.get_real_name()
    return name && name !== "Unknown" ? name : userName
}

/** Where other desktops keep the picture of a user */
export const systemFace = (user: string) => `/var/lib/AccountsService/icons/${user}`

const usualFace = () => [`${GLib.get_home_dir()}/.face`, systemFace(userName)].find(isPicture) ?? ""
export const face = settings.lock.face.get((path) => (isPicture(path) ? path : usualFace()))
