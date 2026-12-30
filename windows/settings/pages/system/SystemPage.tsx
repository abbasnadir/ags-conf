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
        <Page title="System">
            <ToCheck />
            <Programs />
            <Hardware />
            <Section title="Your files">
                <LinkRow
                    title="Settings folder"
                    hint="To share or back up. To get all defaults back, stop the shell and delete it."
                    onClicked={() => openFolder(CONFIG_DIR)}
                />
                <LinkRow
                    title="Private folder"
                    hint="Chats, tasks, web logins and your own commands. Don't share it."
                    onClicked={() => openFolder(STATE_DIR)}
                />
            </Section>
        </Page>
    )
}
