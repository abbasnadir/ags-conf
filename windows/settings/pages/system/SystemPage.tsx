// Customize > System.
import { Page } from "../../rows/layout"
import { Hardware } from "./Hardware"
import { Programs } from "./Programs"

export default function SystemPage() {
    return (
        <Page title="System" hint="Programs and hardware that the shell works with">
            <Programs />
            <Hardware />
        </Page>
    )
}
