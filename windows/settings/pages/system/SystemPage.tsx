// Customize > System.
import { runTool } from "../../../../shared/lib/tools"
import { CONFIG_DIR, STATE_DIR } from "../../../../shared/lib/util"
import { closePopup } from "../../../../shared/services/popups"
import { LinkRow, Page, Section } from "../../rows/layout"
import { Hardware } from "./Hardware"
import { Programs } from "./Programs"
import { ToCheck } from "./ToCheck"

function openFolder(path: string) {
    closePopup("settings")
    runTool("files", { path })
}

export default function SystemPage() {
    return (
        <Page title="System" hint="Programs and hardware that the shell works with">
            <ToCheck />
            <Programs />
            <Hardware />
            <Section title="Your files">
                <LinkRow
                    title="Open the folder with all your settings"
                    hint="Settings, shortcuts, styles and pictures, to share or back up. Delete it while the shell is stopped to get all defaults back."
                    onClicked={() => openFolder(CONFIG_DIR)}
                />
                <LinkRow
                    title="Open the folder with your chats"
                    hint="Chats, tasks, web logins, your own commands and what you allowed. Don't share it."
                    onClicked={() => openFolder(STATE_DIR)}
                />
            </Section>
        </Page>
    )
}
