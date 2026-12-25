// Customize > System.
import { runTool } from "../../../../shared/lib/tools"
import { CONFIG_DIR } from "../../../../shared/lib/util"
import { closePopup } from "../../../../shared/services/popups"
import { LinkRow, Page, Section } from "../../rows/layout"
import { Hardware } from "./Hardware"
import { Programs } from "./Programs"

export default function SystemPage() {
    return (
        <Page title="System" hint="Programs and hardware that the shell works with">
            <Programs />
            <Hardware />
            <Section title="Your files">
                <LinkRow
                    title="Open the folder with all your settings"
                    hint="Copy it for a backup or another PC. API keys, web logins and networks aren't in it."
                    onClicked={() => {
                        closePopup("settings")
                        runTool("files", { path: CONFIG_DIR })
                    }}
                />
            </Section>
        </Page>
    )
}
