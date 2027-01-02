// Tells about mistakes in the files of the shell, which come from editing them by hand.
import { Mistake, mistakes } from "../../lib/files/own-file"
import { notify } from "./notifications"

const MOST = 6

function describe({ file, values, restored }: Mistake) {
    if (file.startsWith("ai-chats/")) return "The shell can't read this chat, so it isn't in your list. The file is still in your private folder."
    const kept = `Your version is kept as ${file}.broken.`
    if (!values) return `The shell can't read ${file}, so it uses ${restored ? "the version from before" : "the defaults"}. ${kept}`
    const more = values.length > MOST ? ` and ${values.length - MOST} more` : ""
    return `The shell can't use these values in ${file} and ignores them: ${values.slice(0, MOST).join(", ")}${more}. ${kept}`
}

export function initFileMistakes() {
    let told = 0
    const tell = () => {
        for (const mistake of mistakes.peek().slice(told)) notify(`There is a mistake in ${mistake.file}`, describe(mistake))
        told = mistakes.peek().length
    }
    tell()
    mistakes.subscribe(tell)
}
