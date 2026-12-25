// What websites may use. Everything is asked first or denied.
import { createState } from "gnim"
import { WebKitNS, WebView } from "./webkit"

interface Question {
    site: string
    what: string
    answer(allow: boolean): void
}

const [questions, setQuestions] = createState<Question[]>([])
export { questions }
/** Answers by site and permission, until the shell restarts */
const answers = new Map<string, boolean>()

const siteOf = (url: string) => url.match(/^https?:\/\/[^/?#]+/i)?.[0].toLowerCase() ?? ""

/** What a page wants, or null for things no chat needs. */
function describeRequest(W: WebKitNS, request: InstanceType<WebKitNS["PermissionRequest"]>): string | null {
    if (request instanceof W.UserMediaPermissionRequest) {
        if (W.user_media_permission_is_for_display_device(request)) return "see your screen"
        const devices = [request.is_for_video_device && "camera", request.is_for_audio_device && "microphone"]
        return `use your ${devices.filter(Boolean).join(" and ")}`
    }
    if (request instanceof W.ClipboardPermissionRequest) return "read what you copied"
    if (request instanceof W.GeolocationPermissionRequest) return "know where you are"
    if (request instanceof W.NotificationPermissionRequest) return "send notifications"
    if (request instanceof W.WebsiteDataAccessPermissionRequest) {
        return `share its login with ${request.get_requesting_domain()}`
    }
    return null
}

export function askPermission(W: WebKitNS, view: WebView, request: InstanceType<WebKitNS["PermissionRequest"]>) {
    const site = siteOf(view.uri ?? "")
    // Names of cameras and microphones: only for sites that may use one.
    if (request instanceof W.DeviceInfoPermissionRequest) {
        const known = [...answers].some(([key, yes]) => yes && key.startsWith(`${site} use your`))
        return known ? request.allow() : request.deny()
    }
    const what = describeRequest(W, request)
    if (!site || !what) return request.deny()
    const key = `${site} ${what}`
    const before = answers.get(key)
    if (before !== undefined) return before ? request.allow() : request.deny()
    const question: Question = {
        site,
        what,
        answer(allow) {
            answers.set(key, allow)
            setQuestions(questions.peek().filter((q) => q !== question))
            if (allow) request.allow()
            else request.deny()
        },
    }
    setQuestions([...questions.peek(), question])
}

/** A new page: nobody waits for the old questions any more, and "no" can be asked again. */
export function forgetQuestions() {
    for (const q of questions.peek()) q.answer(false)
    for (const [key, yes] of answers) if (!yes) answers.delete(key)
}
