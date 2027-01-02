// Styles from others can't load anything, and your own ones can use pictures, fonts and other styles.
import GLib from "gi://GLib"
import { cssUrl } from "../../shared/lib/pictures/image"
import { packCss, readOwnCss } from "../../shared/lib/css/own-css"
import { gtkProblem, safeCss, singleColons, unescape, withAddresses, withoutUnknownVars } from "../../shared/lib/css/safe-css"
import { readText, writeText } from "../../shared/lib/util"
import { fillVars } from "../../shared/services/look/css/stylesheet"
import { area, equal, has, ok, test } from "../lib"

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

function read(run: (problem: (text: string) => void) => string) {
    const problems: string[] = []
    return { css: run((text) => problems.push(text)), problems }
}

area("css", () => {
    test("a style of a theme can't load files", () => {
        for (const css of [
            '.a { background-image: url("file:///etc/passwd"); }',
            ".a { background: url(http://x.y/a.png); }",
            '@import "x.css"; .a { color: red; }',
            ".a { background: \\75rl(http://x.y); }",
            '.a { background-image: url("data:image/svg+xml,<svg/>"); }',
            '.a { background: u/**/rl("http://x"); }',
        ]) {
            const { css: safe } = read((problem) => safeCss(css, problem))
            ok(!/url\(|@import/i.test(safe), `${css} became ${safe}`)
        }
    })
    test("it can use its own pictures, and ones that are written into it", () => {
        const own = read((problem) => safeCss('.a { background: url("a.png"); }', problem, (a) => (a === "a.png" ? "url(\"file:///theme/a.png\")" : null)))
        has(own.css, "file:///theme/a.png")
        equal(own.problems, [])
        has(read((problem) => safeCss(`.a { background: url("data:image/png;base64,${PNG}"); }`, problem)).css, "data:image/png;base64,")
    })
    test("lines stay where they are, for the numbers in problems", () => equal(read((p) => safeCss("/* a\nb */\n.a {\n color: red; }", p)).css.split("\n").length, 4))
    test("what would freeze or crash GTK is left out", () => {
        const say = (css: string) => read((problem) => safeCss(css, problem))
        equal(say("(".repeat(200)).css, "")
        equal(say(`${"a".repeat(6000)} { color: red }`).css, "")
        equal(say("a{}".repeat(200000)).css, "")
        has(say("@define-color a mix(@b, @c, 0.5);").problems.join(), "color from other")
    })
    test("double colons become single ones", () => equal(singleColons('.a::hover { content: "::" } /* :: */'), '.a:hover { content: "::" } /* :: */'))
    test("letters written as numbers", () => equal(unescape("\\75 rl \\\" a"), 'url " a'))
    test("addresses in your own styles", () => {
        const { css, problems } = read((onProblem) => withAddresses("a { b: url(x.png) url(  'y' ) }", { load: (a) => (a === "y" ? null : `url("${a}!")`), onProblem }))
        has(css, 'url("x.png!") none')
        equal(problems, [])
        has(read((onProblem) => withAddresses("a { b: url(x", { load: () => null, onProblem })).problems.join(), "quote or a bracket")
        has(read((onProblem) => withAddresses("@import x;", { load: () => null, onProblem })).problems.join(), "@import")
    })
    test("unknown variables", () => {
        const known = (name: string) => name === "primary"
        equal(withoutUnknownVars("a{color:var(--x);margin:var(--primary)}", true, known), "a{;margin:var(--primary)}")
        equal(withoutUnknownVars("a{color:var(--x)}", false, known), "a{color:var(--x)}")
        equal(withoutUnknownVars("a{transform:rotate(var(--x))}", false, known), "a{}")
    })
    test("GTK has the last word", () => {
        const picture = 'label { background-image: url("file:///src/assets/themes/panda/pictures/leaves-2.png"); }'
        equal(gtkProblem("label { color: red; }", true), "")
        has(gtkProblem("label { font-size: 99999px; }", true), "more than a style")
        has(gtkProblem(picture, true), "would load")
        equal(gtkProblem(picture, true, ["file:///src/assets/themes/panda/pictures/leaves-2.png"]), "")
        equal(gtkProblem(picture, false), "")
        has(gtkProblem("label { transform: rotate(99999999deg); }", false), "turns too far")
        has(gtkProblem("label { transition: all 1s cubic-bezier(0, 99, 1, 1); }", false), "cubic-bezier")
        has(gtkProblem(`label { filter: ${"blur(1px) ".repeat(50)}; }`, true), "too many filters")
    })
    test("your own style brings in others, with their pictures and fonts", () => {
        GLib.mkdir_with_parents("/tmp/css", 0o755)
        GLib.file_set_contents("/tmp/css/p.png", GLib.base64_decode(PNG))
        writeText("/tmp/css/font.ttf", "x")
        writeText("/tmp/css/in.css", '.in { background: url("p.png"); }')
        const base = "file:///tmp/css/main.css"
        const problems: string[] = []
        const own = readOwnCss(
            '@import "in.css"; @import "in.css" print; @import url("missing.css"); @font-face { font-family: "My"; src: url("font.ttf"); } .b { background: url(https://a.b/c.png); }',
            base,
            (css) => css,
            (text) => problems.push(text),
        )
        has(own.css, cssUrl("/tmp/css/p.png"))
        has(own.css, "@media print")
        equal(own.fonts, [{ path: "/tmp/css/font.ttf", family: "My" }])
        equal(own.web, [{ address: "https://a.b/c.png", kind: "picture" }])
        has(problems.join(), "missing.css")

        const taken: string[] = []
        const packed = packCss('@import "in.css"; .b { background: url("p.png"); }', base, (path, kind) => (taken.push(`${kind} ${path}`), "files/p.png"), () => {}, false)
        has(packed, 'url("files/p.png")')
        ok(taken.includes("picture /tmp/css/p.png"))
        has(read((p) => packCss('@import "in.css";', base, () => null, p, true)).problems.join(), "can't import other styles")
    })
    test("a style that brings in itself ends", () => {
        writeText("/tmp/css/loop.css", '@import "loop.css"; .loop { color: red; }')
        const { css } = readOwnCss(readText("/tmp/css/loop.css")!, "file:///tmp/css/loop.css", (c) => c, () => {})
        equal(css.match(/\.loop/g)?.length, 1)
    })
    test("variables with something else behind them", () => {
        const fill = (text: string) => read((p) => fillVars(text, p))
        const same = { "var(--none, red)": "red", "var( --none , calc(1px + (2px * 3)) )": "calc(1px + (2px * 3))", "var(--none, var(--other, blue))": "blue", "VAR(--none,)": "", "url(var(--none, rgb(1, 2, 3)))": "url(rgb(1, 2, 3))" }
        for (const [from, to] of Object.entries(same)) equal(fill(`a { b: ${from}; }`), { css: `a { b: ${to}; }`, problems: [] }, from)
        // A bracket is missing, so it stays as it is for the hint of GTK.
        for (const broken of ["var(--none, calc(1px)", "var(--none, red", `var(--none, ${"(".repeat(3000)}`]) equal(fill(`a { b: ${broken}; }`).css, `a { b: ${broken}; }`)
        has(fill("a { --x: var(--y); --y: var(--x); b: var(--x); }").problems.join(), "inside of itself")
        has(fill("a { b: var(--none); }").problems.join(), "no variable called --none")
        const long = fill(`a { --x: ${"y".repeat(3e6)}; b: var(--x) var(--x) var(--x) var(--x); }`)
        equal(long.css, "")
        has(long.problems.join(), "too long together")
        equal(fillVars("a { b: var(--battery); }", null, (name) => (name === "battery" ? "live" : null)), "a { b: live; }")
    })
    test("fonts and addresses with mistakes", () => {
        const own = (css: string, base = "file:///tmp/css/main.css") => {
            const problems: string[] = []
            return { ...readOwnCss(css, base, (c) => c, (text) => problems.push(text)), problems }
        }
        has(own('@font-face { font-family: "A"; }').problems.join(), "Add a url() with a font file")
        const gone = own('@font-face { font-family: "A"; src: local("A"), url("gone.ttf"); }')
        equal(gone.fonts, [])
        has(gone.problems.join(), "gone.ttf")
        // Not a rule, only text
        has(own('/* @font-face { } */ .a { content: "@font-face { }"; }').css, '.a { content: "@font-face { }"; }')
        equal(own("@font-face { font-family: B; src: url(https://a.b/c.ttf); }").web, [{ address: "https://a.b/c.ttf", kind: "font" }])
        // The web can't read files of this PC.
        for (const css of ['.a { background: url("file:///etc/passwd"); }', '.a { background: url("ftp://a.b/c.png"); }', '@import "ftp://a.b";', '.a { background: url("//[broken"); }']) {
            const { css: now, problems } = own(css, "https://a.b/c.css")
            has(problems.join(), "You can't load this address")
            ok(!now.includes("url("), now)
        }
        has(own('.a { background: url("/d.png"); }', "https://a.b/x/c.css").web[0].address, "https://a.b/d.png")
        for (const kind of ["data:image/png;base64,AA", "resource:///a.png"]) has(own(`.a { background: url("${kind}"); }`).css, kind)
        // The same address twice is one file, and a part of a drawing is no other file.
        equal(own(".a { background: url(https://a.b/d.svg#x), url(https://a.b/d.svg#x); }").web.length, 1)
        const many = own(Array.from({ length: 60 }, (_, i) => `@import "in.css" (width: ${i}px);`).join("\n"))
        has(many.problems.join(), "more than 50 styles")
        const packed = read((p) => packCss('.a { background: url("data:image/png;base64,AA") url(https://a.b/c.png) url("gone.png"); }', "file:///tmp/css/main.css", () => null, p, false))
        has(packed.css, 'url("data:image/png;base64,AA") none none')
        has(packed.problems.join(), "isn't downloaded: https://a.b/c.png")
    })
})
