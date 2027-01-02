// Customize > Themes > What changes with the theme.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { scopeOf, setScope } from "../../../../shared/services/look/themes/theme-in-use"
import { Group, GROUPS } from "../../../../shared/settings/scopes"
import { Segmented } from "../../../../shared/ui/Segmented"
import { goBack } from "../../nav"
import { Page, Row, Section } from "../../rows/layout"

const ScopeRow = ({ group }: { group: Group }) => (
    <Row title={group.label} hint={group.hint}>
        <box class="compact-choice" valign={Gtk.Align.CENTER}>
            <Segmented
                options={[
                    { id: "theme", label: "Own in every theme" },
                    { id: "all", label: "Same in all themes" },
                ]}
                value={createComputed(() => scopeOf(group))}
                onSelect={(scope) => setScope(group.id, scope)}
            />
        </box>
    </Row>
)

export function ScopesScreen() {
    return (
        <Page title="What changes with the theme" hint="Power, shortcuts, the clock format and your other settings always stay the same." onBack={goBack}>
            <Section>
                {GROUPS.map((group) => (
                    <ScopeRow group={group} />
                ))}
            </Section>
        </Page>
    )
}
