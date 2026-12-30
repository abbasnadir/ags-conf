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
                    hint="You can share or back up this folder. It has your look, layout and other options. If you want their defaults back, stop the shell and delete the folder. Your own shortcuts and AI services stay."
                    onClicked={() => openFolder(CONFIG_DIR)}
                />
                <LinkRow
                    title="Private folder"
                    hint="Do not share this folder. It contains your shortcuts, AI services, chats, tasks, web logins and commands."
                    onClicked={() => openFolder(STATE_DIR)}
                />
            </Section>
        </Page>
    )
}
