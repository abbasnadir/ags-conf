// Asks before anything is downloaded that your own styles use from the web.
import { createComputed, createState } from "gnim"
import { allWebFiles, deleteUnusedWebFiles, StyleId, styleName, webFiles } from "../../../../shared/services/look/css/custom-css"
import { notify } from "../../../../shared/services/desktop/notifications"
import { popupOpen } from "../../../../shared/services/popups"
import { deleteWebFile, downloadAll, isMissing, movedTo, WebFile, webFileChanges, webFileProblems } from "../../../../shared/lib/css/web-files"
import { tell } from "../../feedback"
import { page } from "../../nav"

/** What isn't here yet, by style */
export const missing = createComputed((): Record<StyleId, WebFile[]> => {
    webFileChanges()
    movedTo()
    return Object.fromEntries(
        Object.entries(webFiles())
            .map(([id, files]) => [id, files.filter((f) => isMissing(f.address))] as const)
            .filter(([, files]) => files.length),
    )
})

/** Where it really comes from */
export const sourceOf = (address: string) => movedTo.peek()[address] ?? address

const [question, setQuestion] = createState<{ id: StyleId; files: WebFile[] } | null>(null)
/** The style that wants something, and all that it wants */
export { question as webQuestion }

const [step, setStep] = createState(-1)
/** How many are done while it downloads, or -1 */
export { step as webStep }

/** Not asked again by itself: you said no, or it was already missing at the start. */
const answered = new Set<string>()
const keyOf = (id: StyleId, { address }: WebFile) => `${id} ${sourceOf(address)}`
const setAnswered = (id: StyleId, files: WebFile[]) => files.forEach((f) => answered.add(keyOf(id, f)))
const isOpen = () => popupOpen("settings").peek() && page.peek() === "theme"

let timer: ReturnType<typeof setTimeout> | null = null
let readyAt = 0
/** Holds the question back for some milliseconds while somebody types, or it would be about the half of an address. */
export const waitToAsk = (ms: number) => (readyAt = Date.now() + ms)

function askSoon() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
        timer = null
        if (question.peek()) return
        if (readyAt > Date.now()) return askSoon()
        for (const [id, files] of Object.entries(missing.peek()) as [StyleId, WebFile[]][]) {
            if (files.every((f) => answered.has(keyOf(id, f)))) continue
            if (isOpen()) return setQuestion({ id, files })
            setAnswered(id, files)
            notify(`“${styleName(id)}” needs files from the web`, "Open Customize > Themes to choose if you want to download them.")
        }
    }, Math.max(0, readyAt - Date.now()))
}

/** Only what is missing right now counts as answered. */
function forgetAnswers() {
    answered.clear()
    for (const [id, files] of Object.entries(missing.peek())) setAnswered(id as StyleId, files)
}

export function initWebQuestion() {
    forgetAnswers()
    missing.subscribe(askSoon)
    popupOpen("settings").subscribe(() => popupOpen("settings").peek() || refuseWeb())
}

export function askForWeb(id: StyleId) {
    const files = missing.peek()[id]
    if (files) setQuestion({ id, files })
}

/** False when there was no question. */
export function refuseWeb() {
    const asked = question.peek()
    if (!asked || step.peek() >= 0) return !!asked
    setAnswered(asked.id, asked.files)
    setQuestion(null)
    return true
}

export async function allowWeb() {
    const asked = question.peek()
    if (!asked || step.peek() >= 0) return
    // A file that has moved to another website is a new question.
    setAnswered(asked.id, asked.files)
    setStep(0)
    try {
        await downloadAll(asked.files, setStep)
    } finally {
        setStep(-1)
        setQuestion(null)
        askSoon()
    }
    const bad = asked.files.filter((f) => webFileProblems.peek()[f.address]).length
    if (bad) tell(bad === 1 ? "One file couldn't be downloaded. Open the style to see why" : `${bad} files couldn't be downloaded. Open the style to see why`, true)
}

/** Deletes a file, without asking for it right after that. */
export function forgetWebFile(file: WebFile) {
    for (const id of Object.keys(allWebFiles.peek())) setAnswered(id as StyleId, [file])
    deleteWebFile(file.address)
}

/** Deletes what no style uses. A style that gets one of these addresses again has to ask again. */
export function deleteUnused() {
    deleteUnusedWebFiles()
    forgetAnswers()
}
