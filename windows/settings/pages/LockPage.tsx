// Customize > Lock screen, which can also be the login screen.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createComputed, createState } from "gnim"
import { hstate } from "../../../shared/lib/hyprland"
import { currentTool, runTool } from "../../../shared/lib/tools"
import { exists, shellQuote, which } from "../../../shared/lib/util"
import { LOGIN_SETUP, loginState, refreshLoginState } from "../../../shared/services/look/login-look"
import { palette } from "../../../shared/services/look/palette"
import { canLock } from "../../../shared/services/power/can-lock"
import { previewLock } from "../../../shared/services/windows"
import { formatNow } from "../../../shared/settings/clock"
import { settings } from "../../../shared/settings/options"
import { resetOptions } from "../../../shared/settings/store"
import { Icon } from "../../../shared/ui/Icon"
import { tell } from "../feedback"
import { ColorRow } from "../rows/ColorRow"
import { choosePicture, PictureRow } from "../rows/ImageRow"
import { ChipsRow, ChoiceRow, percent, px, SliderRow, SwitchRow, TextRow } from "../rows/controls"
import { Block, Page, Row, Section } from "../rows/layout"

const { lock } = settings
const DATES = ["%A, %d %B", "%a %d %b", "%d.%m.%Y", "%Y-%m-%d", "%A", ""]
const role = (name: string) => palette((p) => p[name] ?? "")
const white = createState("#ffffff")[0]
const filled = lock.fieldStyle.get((f) => f === "filled")

const loginOn = loginState((s) => s === "on" || s === "old" || s === "restart")
/** Without a lock or login screen there is nothing to change. */
const used = createComputed(() => canLock() || loginOn())

function Missing() {
    return (
        <Section visible={canLock((can) => !can)}>
            <Block title="Locking is off: hyprlock is missing" hint="Install hyprlock with your package manager, and it's on right away." />
        </Section>
    )
}

function Locking() {
    const screens = hstate.peek().monitors.map((m) => ({ id: m.name, label: m.name }))
    const hasConfig = exists(`${GLib.get_user_config_dir()}/hypr/hyprlock.conf`)
    const hasFingerprint = which("fprintd-verify")
    return (
        <Section title="Locking" visible={canLock((can) => can && (hasConfig || hasFingerprint || screens.length > 1))}>
            <SwitchRow
                title="Use my own hyprlock.conf"
                hint="Then the options below are only for the login screen"
                option={lock.ownConfig}
                visible={hasConfig}
            />
            <SwitchRow
                title="Unlock with a fingerprint"
                hint="The password always works too"
                option={lock.fingerprint}
                visible={hasFingerprint}
            />
            <ChoiceRow
                title="Clock and password on"
                hint="When that screen isn't there, they are on all of them"
                option={lock.screen}
                options={[{ id: "", label: "All screens" }, ...screens]}
                visible={screens.length > 1}
            />
        </Section>
    )
}

function Movement() {
    const sample = (icon: string) => (
        <button class="lock-power">
            <box class="lock-face">
                <Icon name={icon} size={20} />
            </box>
        </button>
    )
    return (
        <Section title="Animations" hint="How fast they are is in Personalization > Animations">
            <ChoiceRow
                title="Buttons under the mouse"
                option={lock.effect}
                options={[
                    { id: "morph", label: "Change shape" },
                    { id: "grow", label: "Grow" },
                    { id: "lift", label: "Lift" },
                    { id: "glow", label: "Glow" },
                    { id: "none", label: "None" },
                ]}
            />
            <ChoiceRow
                title="Movement"
                option={lock.curve}
                options={[
                    { id: "smooth", label: "Smooth" },
                    { id: "springy", label: "Springy" },
                    { id: "snappy", label: "Snappy" },
                    { id: "even", label: "Even" },
                ]}
            />
            <Row title="Try it here" hint="These buttons do nothing">
                <box spacing={8} valign={Gtk.Align.CENTER}>
                    {["bedtime", "restart_alt", "power_settings_new"].map(sample)}
                </box>
            </Row>
        </Section>
    )
}

function Background() {
    const hasPicture = lock.picture.get((p) => p !== "")
    const noPicture = lock.picture.get((p) => p === "")
    return (
        <Section title="Background">
            <PictureRow title="Picture" image={lock.picture} />
            <SliderRow title="Blur" option={lock.blur} min={0} max={60} step={2} format={(v) => (v ? px(v) : "None")} visible={hasPicture} />
            <SliderRow title="Darkness" hint="Keeps text readable on bright pictures" option={lock.darkness} min={0} max={0.9} step={0.02} format={percent} />
            <ColorRow title="Color" option={lock.color} usualColor={role("surface_dim")} visible={noPicture} />
            <ColorRow title="Second color" hint="Makes it a gradient" option={lock.color2} usual="None" visible={noPicture} />
        </Section>
    )
}

function ClockAndDate() {
    const on = lock.clock.get
    return (
        <Section title="Clock and text">
            <SwitchRow title="Clock" option={lock.clock} />
            <ChoiceRow
                title="Style"
                option={lock.clockStyle}
                options={[
                    { id: "line", label: "One line" },
                    { id: "stacked", label: "Hours above minutes" },
                ]}
                visible={on}
            />
            <SliderRow title="Size" option={lock.clockSize} min={40} max={260} step={4} format={px} visible={on} />
            <ChoiceRow
                title="Thickness"
                option={lock.clockWeight}
                options={[
                    { id: "200", label: "Thin" },
                    { id: "300", label: "Light" },
                    { id: "500", label: "Medium" },
                    { id: "800", label: "Bold" },
                ]}
                visible={on}
            />
            <TextRow title="Font" hint="Name of an installed font" option={lock.clockFont} placeholder="Default" width={24} visible={on} />
            <ColorRow title="Color of the clock" option={lock.clockColor} usualColor={lock.textColor.get((c) => c || "#ffffff")} visible={on} />
            <ChipsRow title="Date" option={lock.date} options={DATES.map((f) => ({ id: f, label: (f && formatNow(f)) || "None" }))} />
            <SliderRow title="Size of the date" option={lock.dateSize} min={12} max={48} step={1} format={px} visible={lock.date.get((d) => d !== "")} />
            <TextRow title="Your own text" option={lock.text} placeholder="None" width={30} />
            <ColorRow title="Color of the text" hint="Date, name and your own text" option={lock.textColor} usualColor={white} />
        </Section>
    )
}

function Password() {
    return (
        <Section title="Password field">
            <ChoiceRow
                title="Style"
                option={lock.fieldStyle}
                options={[
                    { id: "filled", label: "Filled" },
                    { id: "outline", label: "Outline" },
                    { id: "underline", label: "Line below" },
                ]}
            />
            <SliderRow title="Width" option={lock.fieldWidth} min={220} max={600} step={10} format={px} />
            <SliderRow title="Rounded corners" option={lock.fieldRadius} min={0} max={26} step={1} format={px} />
            <ColorRow title="Color" option={lock.fieldColor} usualColor={role("surface_container_high")} />
            <SliderRow title="Opacity" option={lock.fieldOpacity} min={0} max={1} step={0.02} format={percent} visible={filled} />
            <ColorRow title="Color of its text" option={lock.fieldText} usualColor={role("on_surface")} />
            <TextRow title="Text while it is empty" option={lock.prompt} placeholder="Password" width={24} />
        </Section>
    )
}

function You() {
    const pictureButton = (label: string, onClicked: () => void, visible: Parameters<typeof Row>[0]["visible"] = true) => (
        <button class="pill-button" valign={Gtk.Align.CENTER} visible={visible} onClicked={onClicked}>
            <label label={label} />
        </button>
    )
    return (
        <Section title="You">
            <SwitchRow title="Your picture" option={lock.avatar} />
            <Row
                title="Picture"
                hint={lock.face.get((f) => (f ? f.split("/").pop()! : "The default is the file ~/.face"))}
                visible={lock.avatar.get}
            >
                {pictureButton("Default", () => lock.face.set(""), lock.face.get((f) => f !== ""))}
                {pictureButton("Choose a file…", () => void choosePicture().then((path) => path && lock.face.set(path)))}
            </Row>
            <SliderRow title="Size" option={lock.avatarSize} min={48} max={220} step={4} format={px} visible={lock.avatar.get} />
            <SwitchRow title="Your name" option={lock.userName} />
        </Section>
    )
}

function Parts() {
    return (
        <Section title="Layout">
            <ChoiceRow
                title="Place"
                option={lock.layout}
                options={[
                    { id: "center", label: "Center" },
                    { id: "left", label: "Left" },
                    { id: "right", label: "Right" },
                    { id: "split", label: "Top and bottom" },
                ]}
            />
            <SwitchRow title="Music" hint="While something plays" option={lock.music} />
            <SwitchRow title="Battery and network" option={lock.status} />
            <SwitchRow title="Sleep, restart and shut down" option={lock.power} />
            <SwitchRow title="Switch session and log out" hint="For another user or desktop" option={lock.session} />
        </Section>
    )
}

const LOGIN_HINTS = {
    missing: "Needs greetd. Install it with your package manager, then open this again.",
    off: "Looks like this screen, and starts your desktop. Replaces your login manager.",
    on: "In use. It follows what you change here.",
    old: "In use, from an older version of the shell. It follows what you change here.",
    restart: "Restart your PC to finish. Until then there may be no login screen after you log out.",
}

/** Needs the administrator password, so it runs in a terminal where you see what it does. */
function setup(what: "install" | "remove") {
    const script = `${shellQuote(LOGIN_SETUP)} ${what}; echo; read -rp "Press Enter to close"`
    runTool("terminal", { cmd: script }).then(refreshLoginState)
}

function Login() {
    refreshLoginState()
    const canSetup = currentTool("terminal") !== null
    const button = (label: string, what: "install" | "remove", states: string[]) => (
        <button class="pill-button" valign={Gtk.Align.CENTER} visible={loginState((s) => canSetup && states.includes(s))} onClicked={() => setup(what)}>
            <label label={label} />
        </button>
    )
    return (
        <Section title="Login screen">
            <Row title="Use it to log in too" hint={loginState((s) => (canSetup ? LOGIN_HINTS[s] : "Needs a terminal. Install one, or enter yours in System."))}>
                {button("Turn on", "install", ["off"])}
                {button("Update", "install", ["old"])}
                {button("Turn off", "remove", ["on", "old", "restart"])}
            </Row>
            <SwitchRow title="Button next to the password" hint="Enter always works" option={lock.button} visible={loginOn} />
            <ColorRow
                title="Color of the button"
                option={lock.buttonColor}
                usualColor={role("primary")}
                visible={createComputed(() => loginOn() && lock.button())}
            />
        </Section>
    )
}

export default function LockPage() {
    return (
        <Page
            title="Lock screen"
            end={
                (
                    <box spacing={6}>
                        <button
                            class="pill-button"
                            valign={Gtk.Align.CENTER}
                            tooltipText="Any key or moving the mouse closes it for a minute, after that the password"
                            visible={canLock}
                            onClicked={previewLock}
                        >
                            <label label="Show it" />
                        </button>
                        <button class="pill-button" valign={Gtk.Align.CENTER} visible={used} onClicked={() => (resetOptions("lock."), tell("The lock screen is back to default"))}>
                            <label label="Reset" />
                        </button>
                    </box>
                ) as JSX.Element
            }
        >
            <Missing />
            <Locking />
            <box orientation={Gtk.Orientation.VERTICAL} spacing={18} visible={used}>
                <Parts />
                <Movement />
                <Background />
                <ClockAndDate />
                <Password />
                <You />
            </box>
            <Login />
        </Page>
    )
}
