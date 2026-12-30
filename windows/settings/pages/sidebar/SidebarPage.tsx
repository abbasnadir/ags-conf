// Customize > Sidebar: which parts it has, and the sidebar itself. The screens of the parts are in parts.tsx.
import { settings } from "../../../../shared/settings/options"
import { SECTIONS } from "../../../../shared/settings/sidebar-parts"
import { goTo } from "../../nav"
import { SurfaceButtons, SurfaceRows } from "../../rows/SurfaceRows"
import { ChoiceRow, px, SliderRow } from "../../rows/controls"
import { Block, LinkRow, Page, Section } from "../../rows/layout"
import { OrderRows } from "../../rows/lists"

export default function SidebarPage() {
    const { sidebar } = settings
    return (
        <Page
            title="Sidebar"
            hint="You can drag parts to sort them, or click one to change it."
            end={(<SurfaceButtons ids={["sidebar"]} />) as JSX.Element}
        >
            <Section title="Parts">
                <LinkRow title="Buttons at the top" icon="more_horiz" onClicked={() => goTo("sidebar/buttons")} />
                <Block>
                    <OrderRows option={sidebar.sections} parts={SECTIONS} onOpen={(id) => goTo(`sidebar/${id}`)} />
                </Block>
            </Section>
            <Section title="Place and size">
                <ChoiceRow
                    title="Side of the screen"
                    option={sidebar.side}
                    options={[
                        { id: "left", label: "Left" },
                        { id: "right", label: "Right" },
                    ]}
                />
                <SliderRow title="Width" option={sidebar.width} min={400} max={600} step={10} format={px} />
            </Section>
            <SurfaceRows id="sidebar" />
        </Page>
    )
}
