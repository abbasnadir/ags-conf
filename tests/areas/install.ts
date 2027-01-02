// The installer and the script that starts the shell, on every kind of distribution. See tests/pc/areas/install.sh.
import GLib from "gi://GLib"
import { exists, readText, sh, writeText } from "../../shared/lib/util"
import { area, calls, equal, forgetCalls, has, mayLog, ok, test } from "../lib"

const PC = "/tmp/pc"
const HOME = `${PC}/home`
const OFFER = "0.57.1"

type Run = {
    args?: string
    /** What is typed, one answer per line */
    answers?: string
    /** Only basic programs, as on a new system. Otherwise also those of the fake PC. */
    bare?: boolean
    env?: string
    shell?: string
}

/** Runs a script of the copy. Its exit code is the last line. */
async function run(script: string, { args = "", answers, bare = false, env = "", shell = `${HOME}/.config/ags` }: Run = {}) {
    const path = bare ? `${PC}/basic` : `${PC}/more:/tmp/programs:/usr/bin`
    const typed = answers === undefined ? "" : `exec 9< <(printf '%s' ${GLib.shell_quote(answers)}); export ANSWERS=/dev/fd/9; `
    const out = await sh(["/usr/bin/bash", "-c", `cd /; export PATH=${path} HOME=${HOME} ${env}; unset XDG_CONFIG_HOME XDG_DATA_HOME; ${typed}${script.startsWith("/") ? script : `${shell}/${script}`} ${args} 2>&1; echo "code $?"`])
    return { out, code: Number(out.trim().split("code ").at(-1)) }
}
const distribution = (id: string, like = "", offer = OFFER, there = "") => {
    writeText(`${PC}/etc/os-release`, `ID=${id}\nID_LIKE="${like}"\nPRETTY_NAME="Test ${id}"\n`)
    writeText(`${PC}/offer`, offer)
    writeText(`${PC}/offer-there`, there)
    forgetCalls()
}
/** Runs some functions of the installer alone */
const part = (code: string, more: Run = {}) =>
    run("/usr/bin/bash", {
        ...more,
        args: `-c ${GLib.shell_quote(`shell=${HOME}/.config/ags; . $shell/system/install/packages.sh; . $shell/system/install/build.sh; . $shell/system/install/hyprland.sh
            eval "$(sed -n '/^# -* talking/,/^# -* start/p' $shell/install.sh)"
            needed_hyprland=0.57 mode=\${mode:-yes} answers=\${ANSWERS:-/dev/null} work=$(mktemp -d) log=/tmp/pc/log problems= ; find_package_manager; ${code}`)}`,
    })
/** A new home folder with the shell in it */
const newHome = (place = ".config/ags") => sh(["bash", "-c", `rm -rf ${HOME}; mkdir -p ${HOME}/${place}; cp -al ${PC}/shell/. ${HOME}/${place}`])
const installs = () => calls().filter((c) => /^(pacman -S |dnf -y install|zypper -n install|xbps-install -y|apk add|emerge --noreplace|apt-get -y install)/.test(c))

area("install", () => {
    for (const [id, like, name] of [
        ["arch", "", "gtk4"],
        ["endeavouros", "arch", "gtk4"],
        ["fedora", "", "NetworkManager-libnm"],
        ["opensuse-tumbleweed", "opensuse suse", "typelib-1_0-Gtk-4_0"],
        ["debian", "", "gir1.2-gtk-4.0"],
        ["ubuntu", "debian", "gir1.2-gtk-4.0"],
        ["void", "", "libnm"],
        ["alpine", "", "gtk4.0"],
        ["gentoo", "", "gui-libs/gtk"],
    ])
        test(`installs on ${id}`, async () => {
            await newHome()
            distribution(id, like)
            const check = await run("install.sh", { args: "--check", bare: true })
            equal(check.code, 0, check.out)
            for (const text of [`AGS shell on Test ${id}`, "Packages to install", "Material Symbols"]) has(check.out, text)
            ok(!calls().some((c) => c.startsWith("sudo")) && !installs().length, "it changed something while it only looks")
            has(await part("packages_of Gtk-4.0; packages_of NM-1.0; build_packages").then((r) => r.out), name)
            forgetCalls()
            const all = await run("install.sh", { args: "--yes", bare: true })
            // Nothing is really installed, so it says what is still missing.
            equal(all.code, 1)
            has(all.out, "Still missing: hyprland")
            ok(!/syntax error|unbound|not found$/m.test(all.out), all.out.slice(-600))
            const [first] = installs()
            ok(first, `no packages were installed: ${calls().join("\n").slice(0, 300)}`)
            has(first, "hyprland")
            has(first, "kitty")
            ok(calls().indexOf(`sudo ${first}`) >= 0 || calls().some((c) => c.startsWith("sudo env")), "not as an administrator")
        }, 90)

    test("one package that is missing doesn't stop the others", async () => {
        distribution("debian")
        writeText(`${PC}/fails`, "install hyprland kitty")
        const { out } = await part('packages="hyprland kitty" builds= ; install_wanted; echo "problems:$problems"')
        ok(calls().some((c) => c.endsWith("install hyprland")) && calls().some((c) => c.endsWith("install kitty")), calls().join())
        has(out, "one after the other")
        ok(!out.includes("- Not installed"))
        writeText(`${PC}/fails`, "install kitty")
        has((await part('packages="hyprland kitty" builds= fails=1; install_packages() { [ "$1" = hyprland ] && [ $# = 1 ]; }; install_wanted; echo "$problems"')).out, "- Not installed: kitty")
        await sh(["rm", `${PC}/fails`])
    })

    test("gets Hyprland from where its wiki says, and takes that back when it doesn't help", async () => {
        for (const [id, file] of [["fedora", ""], ["void", "xbps.d/10-hyprland.conf"], ["gentoo", "portage/package.use/ags-shell"]]) {
            await newHome()
            distribution(id, "", "0.50.0", "0.57.2")
            const good = await run("install.sh", { args: "--yes", bare: true })
            has(good.out, "Its wiki names this source")
            ok(installs().length, good.out.slice(-500))
            if (file) ok(exists(`${PC}/etc/${file}`), file)
            await sh(["rm", "-f", `${PC}/etc/xbps.d/10-hyprland.conf`])
            distribution(id, "", "0.50.0", "0.51.0")
            const bad = await run("install.sh", { args: "--yes", bare: true })
            equal(bad.code, 1)
            has(bad.out, /so it was removed again|can't run here yet/)
            ok(!installs().length, "it installed something")
            if (file) ok(!exists(`${PC}/etc/${file}`), file)
        }
        distribution("debian", "", "0.50.0")
        has((await run("install.sh", { args: "--yes", bare: true })).out, "can't run here yet")
        distribution("fedora", "", "0.50.0", "0.57.1")
        equal((await run("install.sh", { args: "--check", bare: true })).code, 1)
        ok(!calls().some((c) => c.startsWith("sudo")))
    })

    test("systems that it can't install on", async () => {
        await newHome()
        distribution("nixos")
        has((await run("install.sh", { args: "--yes", bare: true })).out, "NixOS installs programs from its own config")
        distribution("plan9")
        const { out } = await run("install.sh", { args: "--check", bare: true })
        has(out, "doesn't know how to install packages here")
        has(out, "Missing, and not found")
        has((await run("install.sh", { args: "--help" })).out, "only shows what is missing")
        has((await part("as_root id", { bare: true })).out, "code 0")
        has((await part("PATH=/tmp/pc/none; as_root true")).out, "Needs sudo, doas")
    })

    test("asks, and takes your answers", async () => {
        await newHome()
        distribution("arch")
        // Something wrong first, then the second terminal and no lock screen
        const { out } = await run("install.sh", { bare: true, answers: `c\nx\n99\n2\n${"0\n1\n".repeat(20)}q\n` })
        has(out, "Enter = install, c = choose")
        has(out, "1) kitty")
        has(out, "0) none")
        has(out, /Terminal +foot/)
        ok(!installs().length)
        for (const [answers, code] of [["maybe\ny\n", 0], ["n\n", 1], ["\n", 0]] as const) equal((await part('mode=ask; ask "Really?" y', { answers })).code, code, answers)
        equal((await part('mode=ask; ask "Really?" n', { answers: "\n" })).code, 1)
        // Without anybody who could answer
        has((await run("install.sh", { env: "ANSWERS=/no/such/file", bare: true })).out, "Run this in a terminal")
    })

    test("what has no package comes from the projects, if it is the right file", async () => {
        distribution("debian")
        await sh(["mkdir", "-p", `${PC}/web`, `${PC}/make/x/lib/astal/io`])
        await sh(["bash", "-c", `cd ${PC}/make; printf '#!/bin/sh\necho fine\n' >matugen; cp matugen x/sass; chmod +x matugen x/sass; for p in io gtk4; do mkdir -p x/lib/astal/$p; done; for p in apps battery hyprland mpris notifd powerprofiles tray bluetooth wireplumber; do mkdir -p x/lib/$p; done; mkdir -p x/subprojects/appmenu-glib-translator; tar -czf ../web/x.tar.gz x; tar -czf ../web/matugen.tar.gz matugen; echo font >../web/font.ttf`])
        const sum = async (file: string) => (await sh(["sha256sum", `${PC}/web/${file}`])).split(" ")[0]
        const [x, matugen, font] = [await sum("x.tar.gz"), await sum("matugen.tar.gz"), await sum("font.ttf")]
        const sums = `ags_url=h/x.tar.gz astal_url=h/x.tar.gz appmenu_url=h/x.tar.gz ags_sum=${x} astal_sum=${x} appmenu_sum=${x} matugen_url=h/matugen.tar.gz matugen_sum=${matugen} icons_url=h/font.ttf icons_sum=${font} text_url=h/font.ttf text_sum=${font}`
        const made = await part(`${sums}; unpack_real() { :; }; sass_sum() { echo ${x}; }; curl() { case "$*" in *dart-sass*) cp ${PC}/web/x.tar.gz "\${@: -2:1}";; *) command curl "$@";; esac; }
            builds="ags sass matugen icon-font text-font"; install_builds; echo "problems:$problems."`)
        has(made.out, "problems:.")
        for (const file of ["usr/local/bin/matugen", "usr/local/bin/sass", "usr/local/share/ags-shell/files", "home/.local/share/fonts/ags-shell/GoogleSansFlex.ttf"]) ok(exists(`${PC}/${file}`), `${file}: ${made.out}`)
        ok(calls().some((c) => c.startsWith("meson install")))
        // Another file than the one that was checked
        const wrong = await part(`${sums} matugen_sum=0; builds=matugen; install_builds; echo "$problems"`)
        has(wrong.out, "The checksum of h/matugen.tar.gz is wrong")
        has(wrong.out, "matugen could not be downloaded")
        const sumOf = await part('for s in x64 x64-musl arm64 arm64-musl; do sass_sum $s; done; sass_system; matugen_runs; echo done')
        equal(sumOf.out.match(/^[\da-f]{64}$/gm)?.length, 4)
        distribution("arch")
        has((await part('aur_helper; builds=ags; install_builds; echo "$problems"')).out, "paru")
        has(calls().join("\n"), "paru -S --needed --noconfirm aylurs-gtk-shell")
    })

    test("services, and questions about special hardware", async () => {
        distribution("debian")
        await part('wanted=" power-profiles-daemon tuned-ppd"; pgrep() { return 1; }; set_up_services')
        for (const name of ["NetworkManager", "power-profiles-daemon", "tuned-ppd"]) has(calls().join("\n"), `systemctl enable --now ${name}.service`)
        // Something else has the network, and nobody says yes.
        has((await part('pgrep() { [ "$2" = iwd ]; }; set_up_services; echo "$problems"')).out, "Without NetworkManager")
        await sh(["rm", "-rf", "/run/systemd/system"])
        await part("turn_on nothing NetworkManager")
        ok(exists("/var/service/NetworkManager") || (await sh(["ls", "-l", "/var/service"])).includes("NetworkManager"))
        await sh(["mkdir", "-p", `${PC}/etc/init.d`, `${PC}/kernel`])
        writeText(`${PC}/etc/init.d/bluetooth`, "")
        forgetCalls()
        await part("turn_on bluetooth")
        has(calls().join("\n"), "rc-update add bluetooth default")
        await sh(["mkdir", "-p", "/run/systemd/system", `${PC}/etc/apparmor.d`])
        // Ubuntu, and a laptop with fans
        writeText(`${PC}/kernel/apparmor_restrict_unprivileged_userns`, "1")
        await sh(["bash", "-c", "echo hp >/sys/class/hwmon/hwmon1/name"])
        mayLog("udevadm")
        const { out } = await part("ask() { return 0; }; available() { return 1; }; have() { return 0; }; udevadm() { :; }; set_up_extras")
        ok(exists(`${PC}/etc/udev/rules.d/90-ags-fans.rules`), out)
        has(readText(`${PC}/etc/apparmor.d/bwrap`), "userns,")
    })

    test("moves to where it can stay, and goes on from there", async () => {
        await newHome("Downloads/ags-conf")
        distribution("debian")
        const { out } = await run("install.sh", { args: "--yes", shell: `${HOME}/Downloads/ags-conf` })
        has(out, "Moved. The installer goes on from there.")
        ok(exists(`${HOME}/.config/ags/app.tsx`) && !exists(`${HOME}/Downloads/ags-conf`))
        // Hyprland gets a config that loads the shell.
        const config = readText(`${HOME}/.config/hypr/hyprland.lua`)
        for (const line of ['pcall(require, "ags.before")', 'require("ags.shell")', "/.config/ags/system/run.sh"]) has(config, line)
        // A second time there is nothing left to do there.
        const again = await run("install.sh", { args: "--yes", shell: `${HOME}/.config/ags` })
        equal(readText(`${HOME}/.config/hypr/hyprland.lua`), config)
        ok(!again.out.includes("Moved"))
        // With another thing in that place
        await sh(["cp", "-r", `${PC}/shell`, `${HOME}/other`])
        await sh(["rm", `${HOME}/.config/hypr/hyprland.lua`])
        has((await run("install.sh", { args: "--yes", shell: `${HOME}/other` })).out, "There is something else in")
    }, 120)

    test("never breaks a config of Hyprland", async () => {
        await newHome()
        distribution("debian")
        const dir = `${HOME}/.config/hypr`
        const file = `${dir}/hyprland.lua`
        await sh(["mkdir", "-p", dir])
        // The older kind is only replaced when you say so.
        writeText(`${dir}/hyprland.conf`, "bind = SUPER, Q, killactive\n")
        has((await part("connect_hyprland; echo \"$problems\"")).out, "your config is hyprland.conf")
        ok(!exists(file))
        writeText(file, 'hl.bind("SUPER + Q" oops\n')
        has((await part("connect_hyprland")).out, "It has a mistake already")
        equal(readText(file), 'hl.bind("SUPER + Q" oops')
        const own = 'hl.bind("SUPER + Q", hl.dsp.window.close())\n-- exec waybar\nhl.on("hyprland.start", function() hl.exec_cmd("waybar") end)\n'
        writeText(file, own)
        const done = await part("connect_hyprland; config_is_ready && echo ready; doubled")
        has(done.out, "ready")
        has(done.out, "waybar")
        has(readText(file), own.trim())
        equal(readText(`${file}.before-ags`), own.trim())
        // One that the shell would break is as before.
        writeText(file, own)
        has((await part('last_lines() { echo "oops("; }; connect_hyprland')).out, "so it is as before")
        equal(readText(file), own.trim())
        await sh(["chmod", "a-w", file])
        has((await part("connect_hyprland")).out, "can't be changed from here")
        await sh(["chmod", "u+w", file])
        // The folder of the shell is gone.
        writeText(file, `pcall(require, "ags.before")\nrequire("ags.shell")\nhl.exec_cmd("/gone/system/run.sh")\n`)
        has((await part('connect_hyprland; echo "$problems"')).out, "from a folder that is gone")
        has((await part("first_terminal")).out, "kitty")
    })

    test("run.sh starts the shell again after a crash, and gives up in the end", async () => {
        await newHome()
        writeText("/tmp/programs/ags", '#!/bin/sh\necho "ags $*" >>/tmp/calls.log\ncat /tmp/pc/ags-says\nexit $(cat /tmp/pc/ags-ends)\n')
        await sh(["ln", "-sf", "/src/tests/pc/programs/stub", "/tmp/programs/hyprctl"])
        await sh(["chmod", "+x", "/tmp/programs/ags"])
        const start = async (says: string, code: number, env = "HYPRLAND_INSTANCE_SIGNATURE=x") => {
            forgetCalls()
            writeText(`${PC}/ags-says`, says)
            writeText(`${PC}/ags-ends`, String(code))
            return run("system/run.sh", { env })
        }
        has((await start("", 0, "HYPRLAND_INSTANCE_SIGNATURE=")).out, "only runs inside Hyprland")
        equal((await start("", 0)).code, 0)
        equal(calls().filter((c) => c.startsWith("ags run")).length, 1)
        equal((await start("Typelib file for namespace 'NM', version '1.0' not found", 1)).code, 1)
        has(calls().join("\n"), "not installed: NM")
        equal((await start("bad", 1)).code, 1)
        equal(calls().filter((c) => c.startsWith("ags run")).length, 5)
        has(calls().join("\n"), "keeps crashing")
        equal(readText(`${HOME}/.cache/ags-shell/crashes`)!.trim().split("\n").length, 4)
        await sh(["rm", "/tmp/programs/ags", "/tmp/programs/hyprctl"])
    })

    test("every function of the installer ran", async () => {
        const all = (await sh(["bash", "-c", `sed -n 's/^\\([a-z_]*\\)() {.*/\\1/p' /src/install.sh /src/system/install/*.sh | sort -u`])).split("\n")
        const ran = new Set((readText(`${PC}/ran-functions`) ?? "").split("\n"))
        ok(all.length > 50, String(all.length))
        equal(all.filter((name) => !ran.has(name)), [])
    })
})
