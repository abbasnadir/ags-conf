// Customize > Themes > Pictures: every picture of the theme in use, by where you see it.
import { createComputed } from "gnim"
import { settings } from "../../../../../shared/settings/options"
import { goBack, goOn } from "../../../nav"
import { LinkRow, Page, Section } from "../../../rows/layout"
import { Backgrounds } from "./Backgrounds"
import { NextToBar } from "./NextToBars"
import { fileName, Preview } from "./parts"

const { wallpaper, lock } = settings

export function PicturesScreen() {
    const lockHint = lock.picture.get((p) => (p ? fileName(p) : "No picture, only a color"))
    return (
        <Page title="Pictures" hint="Everything that you see on the screen now. Point at a picture next to a bar to find it there." onBack={goBack}>
            <Section title="Desktop and lock screen">
                <LinkRow
                    title="Wallpaper"
                    hint={wallpaper.current.get(fileName)}
                    start={(<Preview image={wallpaper.current.get} />) as JSX.Element}
                    onClicked={() => goOn("theme/wallpaper")}
                />
                <LinkRow
                    title="Lock screen"
                    hint={lockHint}
                    start={(<Preview image={createComputed(() => lock.picture())} />) as JSX.Element}
                    onClicked={() => goOn("lock")}
                />
            </Section>
            <NextToBar edge="top" title="Hanging from the top bar" />
            <NextToBar edge="bottom" title="Standing on the bottom bar" />
            <Backgrounds />
        </Page>
    )
}
