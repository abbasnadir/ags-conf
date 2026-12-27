// Customize > Windows: everything that opens on the screen. The screens of the windows are in screens.tsx.
import { createComputed } from "gnim"
import { isChanged, surfaceInfo } from "../../../../shared/settings/surfaces"
import { Surface } from "../../../../shared/settings/types"
import { goTo } from "../../nav"
import { LinkRow, Page, Section } from "../../rows/layout"
import { WINDOWS } from "./screens"

function WindowRow({ id }: { id: Surface }) {
    const { label, icon } = surfaceInfo(id)
    return (
        <LinkRow
            title={label}
            hint={WINDOWS[id]}
            icon={icon}
            changed={createComputed(() => isChanged(id))}
            onClicked={() => goTo(`windows/${id}`)}
        />
    )
}

export default function WindowsPage() {
    return (
        <Page title="Windows" hint="Everything that opens on the screen">
            <Section>
                <WindowRow id="all" />
            </Section>
            <Section>
                <LinkRow title="Lock screen" hint="Background, clock, password field, also for logging in" icon="lock" onClicked={() => goTo("windows/lock")} />
                {(Object.keys(WINDOWS) as Surface[])
                    .filter((id) => id !== "all")
                    .map((id) => (
                        <WindowRow id={id} />
                    ))}
            </Section>
        </Page>
    )
}
