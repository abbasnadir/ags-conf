// Files of the user: nothing gets lost, nothing dangerous is loaded, and pictures lose their notes.
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import { allow, allowed } from "../../shared/lib/files/allowed"
import { flag, number, shape } from "../../shared/lib/check"
import { copyWithoutNotes } from "../../shared/lib/pictures/clean-picture"
import * as image from "../../shared/lib/pictures/image"
import { leftOut, mistakes, parseJson, readOwn, writeOwn } from "../../shared/lib/files/own-file"
import { fits } from "../../shared/lib/pictures/picture-size"
import * as pictures from "../../shared/lib/pictures/pictures"
import * as shared from "../../shared/lib/files/shared-folder"
import { CONFIG_DIR, exists, readText, sh, STATE_DIR, writeText } from "../../shared/lib/util"
import * as web from "../../shared/lib/css/web-files"
import { area, equal, has, mayLog, ok, test } from "../lib"

const WALLPAPER = `${SRC}/assets/themes/midnight/pictures/midnight.jpg`
const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))
const size = (path: string) => GdkPixbuf.Pixbuf.get_file_info(path).slice(1)
const make = (path: string, ...args: string[]) => sh(["magick", "-size", "60x40", "gradient:red-blue", ...args, path])

area("files", () => {
    const check = shape<{ a: number; b: boolean }>({ a: number, b: flag })

    test("own files are saved and read again", () => {
        ok(writeOwn("test.json", { a: 1, b: true }))
        equal(readOwn("test.json", check), { a: 1, b: true })
        equal(readOwn("nothing.json", check), undefined)
    })
    test("a wrong value is left out, kept and told", () => {
        writeText(`${STATE_DIR}/test.json`, '{"a": 1, "b": "yes"}')
        equal(readOwn("test.json", check), { a: 1 })
        has(readText(`${STATE_DIR}/test.json.broken`), "yes")
        ok(mistakes.peek().some((m) => m.file === "test.json" && m.values?.includes("b")))
    })
    test("a damaged file is replaced by the one from before", () => {
        writeOwn("test.json", { a: 2 })
        writeText(`${STATE_DIR}/test.json`, "{ a: ")
        equal(readOwn("test.json", check), { a: 2 })
        writeText(`${STATE_DIR}/test.json`, "[")
        writeText(`${STATE_DIR}/test.json.bak`, "[")
        equal(readOwn("test.json", check), undefined)
        ok(!exists(`${STATE_DIR}/test.json`))
    })
    test("names of what was left out", () => {
        equal(leftOut({ a: { b: 1, c: 2 }, d: "" }, { a: { b: 1 } }), ["a.c"])
        equal(leftOut([1, 2], [1]), ["a list entry"])
        equal(leftOut([{ a: 1 }], [{}]), ["entry 1.a"])
        equal(parseJson("nope"), undefined)
        equal(parseJson("[1]"), [1])
    })

    test("links in the shared folder have to be allowed", () => {
        writeText("/tmp/outside.css", "secret")
        GLib.unlink(`${CONFIG_DIR}/link.css`)
        ok(shared.writeShared("real.css", "mine"))
        equal(shared.readShared("real.css"), "mine")
        equal(shared.readShared("real.css", 2), null)
        equal(shared.sharedPath("../x"), null)
        GLib.spawn_command_line_sync(`ln -s /tmp/outside.css ${CONFIG_DIR}/link.css`)
        equal(shared.readShared("link.css"), null)
        ok(!shared.writeShared("link.css", "x"))
        equal(shared.foundLinks.peek()["link.css"], "/tmp/outside.css")
        shared.allowLink("link.css")
        equal(shared.readShared("link.css"), "secret")
        equal(shared.foundLinks.peek()["link.css"], undefined)
        shared.removeLink("link.css")
        ok(!exists(`${CONFIG_DIR}/link.css`) && exists("/tmp/outside.css"))
        ok(shared.sharedFiles("")!.includes("real.css"))
        ok(Array.isArray(shared.sharedFolders("")))
        equal(shared.sharedFiles("no-folder"), null)
        equal(shared.sharedName("a"), "ags-shell/a")
        GLib.unlink(`${CONFIG_DIR}/real.css`)
    })
    test("answers are kept", () => {
        allow({ sites: ["https://a.b"] })
        equal(allowed.peek().sites, ["https://a.b"])
        has(readText(`${STATE_DIR}/allowed.json`), "https://a.b")
    })

    test("all kinds of pictures have a size", async () => {
        for (const kind of ["png", "jpg", "gif", "bmp", "tiff", "webp", "ico", "avif", "jxl", "qoi", "ppm", "xpm"]) {
            const path = `/tmp/size.${kind}`
            await make(path)
            if (!exists(path)) continue
            ok(image.isPicture(path), kind)
        }
        writeText("/tmp/a.svg", '<svg width="1cm" height="2in"></svg>')
        ok(image.isPicture("/tmp/a.svg"))
        await sh("gzip -kfS z /tmp/a.svg")
        ok(image.isPicture("/tmp/a.svgz"), "svgz")
    })
    test("gigantic and broken pictures aren't loaded", () => {
        const png = (w: number, h: number) => {
            const d = new Uint8Array(33)
            d.set(bytes("\x89PNG\r\n\x1a\n"))
            new DataView(d.buffer).setUint32(16, w)
            new DataView(d.buffer).setUint32(20, h)
            return d
        }
        ok(fits(png(100, 100)))
        ok(!fits(png(60000, 60000)))
        for (const text of ['<svg width="1e9" height="1"/>', "<svg viewBox='0 0 99999 99999'/>", '<svg width="&a;"/>', "<html>", "P6 99999 99999 255", "\xff\xd8\xff", "RIFF1234WEBPxxxx", "hello", ""]) ok(!fits(bytes(text)), text)
        for (const path of [null, "a.png", "/dev/zero", "/tmp", "/missing"]) ok(!image.isPicture(path), String(path))
    })
    test("addresses of files", () => {
        equal(image.localPath("file:///a%20b"), "/a b")
        equal(image.localPath("/a b"), "/a b")
        equal(image.localPath("http://x"), null)
        equal(image.localPath(""), null)
        equal(image.cssUrl("/a b#"), 'url("file:///a%20b%23")')
        has(image.pictureStyle(WALLPAPER), "background-image")
        equal(image.pictureStyle("/missing"), "")
    })
    test("small, square and blurred copies", () => {
        equal(size(image.scaledImage(WALLPAPER, 100, 1000))[0], 100)
        equal(size(image.squareImage(WALLPAPER, 64)), [64, 64])
        ok((size(image.blurredImage(WALLPAPER, 3))[0] as number) >= 640)
        ok(image.thumbnail(WALLPAPER) !== WALLPAPER)
        equal(image.thumbnail(WALLPAPER), image.thumbnail(WALLPAPER))
        equal(image.scaledImage("/tmp/size.png", 500, 500), "/tmp/size.png")
        equal(image.thumbnail("/missing.png"), "/missing.png")
    })
    test("a changed file has another state", () => {
        writeText("/tmp/state", "a")
        const before = [image.fileState("/tmp/state"), image.exactState("/tmp/state")]
        writeText("/tmp/state", "ab")
        ok(before[0] !== image.fileState("/tmp/state") && before[1] !== image.exactState("/tmp/state"))
        equal([image.fileState("/missing"), image.exactState("/missing")], ["", ""])
    })
    test("copies have no notes, and look the same", async () => {
        for (const kind of ["jpg", "png", "webp", "gif"]) {
            const [from, to] = [`/tmp/notes.${kind}`, `/tmp/clean.${kind}`]
            await make(from, "-set", "comment", "SECRET-PLACE", "-set", "exif:Artist", "SECRET-NAME")
            const marked = GLib.file_get_contents(from)[1]
            if (kind === "png") has(String.fromCharCode(...marked), "SECRET")
            ok(await copyWithoutNotes(from, to), kind)
            ok(!String.fromCharCode(...GLib.file_get_contents(to)[1]).includes("SECRET"), `${kind} still has its notes`)
            equal(await sh(["magick", "compare", "-metric", "AE", from, to, "null:"]), "", kind)
            equal(size(to), size(from), kind)
        }
        ok(await copyWithoutNotes("/tmp/size.bmp", "/tmp/clean-bmp.png"))
        ok(await copyWithoutNotes("/tmp/a.svg", "/tmp/clean-svg.png", true))
        mayLog("fake.jpg")
        writeText("/tmp/fake.jpg", "nothing")
        ok(!(await copyWithoutNotes("/tmp/fake.jpg", "/tmp/clean-fake.jpg")))
        ok(!exists("/tmp/clean-fake.jpg") && !exists("/tmp/clean-fake.jpg.unfinished"))
    })
    test("a turned photo stays turned", async () => {
        for (const kind of ["jpg", "webp"]) {
            const from = `/tmp/turned.${kind}`
            await sh(["magick", "-size", "60x40", "xc:red", "/tmp/plain.jpg"])
            const plain = GLib.file_get_contents("/tmp/plain.jpg")[1]
            const note = bytes("\xff\xe1\0\x22Exif\0\0II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x06\0\0\0\0\0\0\0")
            GLib.file_set_contents("/tmp/turned.jpg", new Uint8Array([...plain.slice(0, 2), ...note, ...plain.slice(2)]))
            if (kind !== "jpg") await sh(["magick", "/tmp/turned.jpg", from])
            const before = await sh(["magick", "identify", "-format", "%[orientation]", from])
            ok(await copyWithoutNotes(from, `/tmp/turned-clean.${kind}`))
            equal(before, "RightTop", kind)
            equal(await sh(["magick", "identify", "-format", "%[orientation]", `/tmp/turned-clean.${kind}`]), before, kind)
        }
    })

    test("finding pictures again on another PC", () => {
        equal(pictures.shortPath(`${GLib.get_home_dir()}/a`), "~/a")
        has(pictures.copyName("/a/Sea view.jpg"), /^Sea view-[0-9a-f]{8}\.jpg$/)
        has(pictures.copyName("/a/drawing.svg"), /\.png$/)
        equal(pictures.findPicture("/other/assets/themes/midnight/pictures/midnight.jpg"), WALLPAPER)
        equal(pictures.findPicture("/gone/x.png"), "/gone/x.png")
        equal(pictures.picture("--quit"), undefined)
        equal(pictures.ownPicture("~/a"), `${GLib.get_home_dir()}/a`)
        equal(pictures.ownPicture(3), undefined)
        ok(pictures.readyFolders().includes("forest"))
        equal(pictures.readyStyle("no-such-theme"), undefined)
        equal(pictures.folderStyle("themes/My theme"), "themes/My theme")
        equal(pictures.folderStyle("themes/../x"), undefined)
        equal(pictures.themeName(".hidden"), undefined)
    })

    test("files from the web", async () => {
        const at = (name: string) => `http://127.0.0.1:11434/${name}`
        ok(web.isMissing(at("a.png")))
        const steps: number[] = []
        await web.downloadAll([{ address: at("a.png"), kind: "picture" }, { address: at("a.css"), kind: "style" }, { address: at("gone"), kind: "font" }, { address: at("b.css"), kind: "picture" }, { address: at("moved.css"), kind: "style" }], (n) => steps.push(n))
        equal(steps, [0, 1, 2, 3, 4])
        ok(!web.isMissing(at("a.png")) && image.isPicture(web.webFilePath(at("a.png"))))
        has(readText(web.webFilePath(at("a.css"))), "color: red")
        has(web.webFileProblems.peek()[at("gone")], "isn't there")
        ok(at("b.css") in web.webFileProblems.peek(), "a style isn't a picture")
        equal(web.movedTo.peek()[at("moved.css")], "http://localhost:11434/a.css")
        ok((web.webFileSize(at("a.png")) ?? 0) > 100)
        equal(web.webFileSize(at("gone")), null)
        equal(web.siteOf("https://me@A.b:8/c"), "a.b:8")
        const others = web.otherWebFiles([at("a.png")])
        equal(others.names.length, 1)
        web.deleteOtherWebFiles([at("a.png")])
        equal(web.otherWebFiles([at("a.png")]).names, [])
        web.deleteWebFile(at("a.png"))
        ok(web.isMissing(at("a.png")))
    })

    test("what websites can answer instead of a file", async () => {
        const at = (name: string) => `http://127.0.0.1:11434/${name}`
        const files: [string, web.WebKind, string][] = [
            ["round.css", "style", "around in circles"],
            ["mail.css", "style", "isn't on the web"],
            ["empty.css", "style", "it is empty"],
            ["page.css", "style", "a page and not a style"],
            ["broken.css", "style", "answered with 503"],
            ["huge.css", "style", "bigger than 5 MB"],
            ["page.png", "picture", "isn't a picture"],
            ["page.ttf", "font", "isn't a font"],
        ]
        await web.downloadAll([...files.map(([name, kind]) => ({ address: at(name), kind })), { address: "no address", kind: "style" }, { address: "http://127.0.0.1:1/a.css", kind: "style" }])
        for (const [name, , why] of files) {
            has(web.webFileProblems.peek()[at(name)], why)
            ok(web.isMissing(at(name)), name)
        }
        has(web.webFileProblems.peek()["no address"], "isn't a web address")
        ok(web.webFileProblems.peek()["http://127.0.0.1:1/a.css"])
        equal(web.otherWebFiles([]).names, [], "something unfinished was left")
        // Another place on the same website is fine.
        await web.downloadAll([{ address: at("there.css"), kind: "style" }, { address: at("font.ttf"), kind: "font" }])
        ok(!web.isMissing(at("there.css")) && !web.isMissing(at("font.ttf")))
        web.deleteOtherWebFiles([])
    })

    /** Numbers in a file, `little` = the lowest byte first */
    const number16 = (n: number, little = false) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255])
    const number32 = (n: number, little = false) => (little ? [...number16(n & 65535, true), ...number16(n >>> 16, true)] : [...number16(n >>> 16), ...number16(n & 65535)])
    const file = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...bytes(p)] : p)))
    /** Pixels of a picture are the last thing that a limit could know, so this tries one that fits and one that doesn't. */
    const limits = (name: string, make: (w: number, h: number) => Uint8Array, [w, h] = [60000, 60000]) => {
        ok(fits(make(200, 100)), `${name}: a small one is refused`)
        ok(!fits(make(w, h)), `${name}: a gigantic one is loaded`)
    }

    test("the size is found in every kind of every format", () => {
        // JPEG XL writes it bit by bit.
        const jxl = (fields: [value: number, bits: number][]) => {
            const all = fields.map(([value, count]) => [...value.toString(2).padStart(count, "0")].reverse().join("")).join("").padEnd(80, "0")
            return file("\xff\n", all.match(/.{8}/g)!.map((b) => parseInt([...b].reverse().join(""), 2)))
        }
        ok(fits(jxl([[1, 1], [3, 5], [0, 3], [3, 5]])), "small jxl")
        ok(fits(jxl([[1, 1], [3, 5], [1, 3]])), "square jxl")
        limits("jxl", (w, h) => jxl([[0, 1], [3, 2], [h - 1, 30], [0, 3], [3, 2], [w - 1, 30]]))
        limits("wide jxl", (_, h) => jxl([[0, 1], [2, 2], [h - 1, 18], [7, 3]]))
        const box = (kind: string) => file("\0\0\0\x0cJXL \r\n\x87\n", "\0\0\0\x20", kind, kind === "jxlp" ? "\0\0\0\0" : "", [...jxl([[1, 1], [3, 5], [1, 3]])])
        ok(fits(box("jxlc")) && fits(box("jxlp")))
        ok(!fits(file("\0\0\0\x0cJXL \r\n\x87\nnothing of it is here")) && !fits(file("\0\0\0\x0cJXL \r\n\x87\njxlcnothing")))

        const webp = (kind: string, rest: number[]) => file("RIFF\0\0\0\0WEBP", kind, [0, 0, 0, 0], rest)
        const number24 = (n: number) => [n & 255, (n >> 8) & 255, n >> 16]
        limits("webp with notes", (w, h) => webp("VP8X", [0, 0, 0, 0, ...number24(w - 1), ...number24(h - 1)]))
        // This kind can't be too big.
        const [w, h] = [200, 100]
        ok(fits(webp("VP8L", [0x2f, (w - 1) & 255, ((w - 1) >> 8) | (((h - 1) & 3) << 6), (h - 1) >> 2, 0])))

        const tiff = (little: boolean, kind: number) => (w: number, h: number) => file(little ? "II" : "MM", number16(42, little), number32(8, little), number16(3, little), ...[[254, 4, 0], [256, kind, w], [257, kind, h]].map(([tag, k, value]) => [...number16(tag, little), ...number16(k, little), ...number32(1, little), ...(k === 3 ? [...number16(value, little), 0, 0] : number32(value, little))]), number32(0, little))
        for (const little of [true, false]) for (const kind of [3, 4]) limits(`tiff ${little} ${kind}`, tiff(little, kind))
        const long = (n: number) => [...number32(n, true), 0, 0, 0, 0]
        limits("big tiff", (w, h) => file("II+\0", number16(8, true), [0, 0], long(16), long(2), ...[[256, w], [257, h]].map(([tag, value]) => [...number16(tag, true), ...number16(4, true), ...long(1), ...long(value)])))
        ok(!fits(file("II*\0", number32(8, true), number16(0, true))), "a tiff without a size")

        limits("old bmp", (w, h) => file("BM", new Array(12).fill(0), number32(12, true), number16(w, true), number16(h, true)))
        limits("bmp", (w, h) => file("BM", new Array(12).fill(0), number32(40, true), number32(w, true), number32(h, true)))
        const icon = (inside: number[]) => file("\0\0\x01\0", number16(1, true), new Array(12).fill(0), number32(22, true), inside, new Array(24).fill(0))
        limits("icon with a png", (w, h) => icon([...bytes("\x89PNG\r\n\x1a\n\0\0\0\rIHDR"), ...number32(w), ...number32(h)]))
        ok(!fits(file("\0\0\x01\0\0\0")), "an icon with nothing in it")
        // Parts without a length, and filling
        limits("jpeg", (w, h) => file("\xff\xd8\xff\x01\xff\xd0\xff\xff\xfe\0\x04ab\xff\xc0\0\x11\x08", number16(h), number16(w), new Array(9).fill(0)))
        equal(fits(new Uint8Array([0x1f, 0x8b, 1, 2, 3])), false)
    })

    test("unusual photos and animations lose their notes too", async () => {
        const save = (name: string, data: Uint8Array) => (GLib.file_set_contents(`/tmp/${name}`, data), `/tmp/${name}`)
        const load = (path: string) => GLib.file_get_contents(path)[1]
        const text = (path: string) => String.fromCharCode(...load(path))
        const turned = async (path: string) => sh(["magick", "identify", "-format", "%[orientation]", path])
        await sh(["magick", "-size", "60x40", "gradient:red-blue", "/tmp/base.jpg"])
        const plain = load("/tmp/base.jpg")
        const part = (marker: number, content: string) => file([0xff, marker], number16(content.length + 2), content)
        const jpeg = (...parts: Uint8Array[]) => file([...plain.slice(0, 2)], ...parts.map((p) => [...p]), [...plain.slice(2)])
        /** Notes with these entries */
        const exif = (...entries: [tag: number, value: number][]) => `Exif\0\0MM\0*\0\0\0\x08${String.fromCharCode(...number16(entries.length), ...entries.flatMap(([tag, value]) => [...number16(tag), 0, 3, 0, 0, 0, 1, ...number16(value), 0, 0]))}\0\0\0\0`
        const copy = async (name: string, data: Uint8Array) => {
            const to = `/tmp/copy-${name}`
            ok(await copyWithoutNotes(save(name, data), to), name)
            ok(!text(to).includes("SECRET"), `${name} still has its notes`)
            equal(size(to), [60, 40], name)
            return to
        }
        equal(await turned(await copy("turned.jpg", jpeg(part(0xe1, exif([0x10f, 1], [0x112, 8]))))), "LeftBottom")
        // Two notes: the first one counts. A turn that doesn't exist, and notes that end too early
        equal(await turned(await copy("two.jpg", jpeg(part(0xe1, exif([0x112, 3])), part(0xe1, exif([0x112, 6]))))), "BottomRight")
        for (const [name, note] of [["odd", exif([0x112, 99])], ["short", "Exif\0\0MM\0*\0\0\x7f\xff"], ["none", exif([0x10f, 1])], ["other", "http://ns.adobe.com/xap/SECRET"]]) await copy(`${name}.jpg`, jpeg(part(0xe1, note)))
        const colors = await copy("colors.jpg", jpeg(part(0xe2, `ICC_PROFILE\0\x01\x01${"x".repeat(20)}`), part(0xed, "Photoshop SECRET"), part(0xfe, "SECRET"), part(0xe0, `JFIF\0${"SECRET".repeat(5)}`)))
        has(text(colors), "ICC_PROFILE")
        // Filling before a part, a video after the end, and a photo whose end is missing
        await copy("video.jpg", file([...jpeg(file("\xff"))], "SECRET video"))
        await copy("cut.jpg", plain.slice(0, -2))
        // Damaged ones are drawn again, or refused
        const wrong = `${save("wrong.jpg", file([...plain.slice(0, 2)], "SECRET", [...plain.slice(2)]))}`
        mayLog("could not copy")
        if (await copyWithoutNotes(wrong, "/tmp/copy-wrong.jpg")) ok(!text("/tmp/copy-wrong.jpg").includes("SECRET"))

        await sh(["magick", "/tmp/base.jpg", "-quality", "50", "/tmp/base.webp"])
        const webp = load("/tmp/base.webp")
        const chunk = (name: string, content: string) => file(name, number32(content.length, true), content, content.length % 2 ? [0] : [])
        const head = (flags: number) => chunk("VP8X", String.fromCharCode(flags, 0, 0, 0, 59, 0, 0, 39, 0, 0))
        const whole = (...parts: Uint8Array[]) => file("RIFF", number32(parts.reduce((sum, p) => sum + p.length, 4), true), "WEBP", ...parts.map((p) => [...p]))
        const inner = webp.slice(12)
        equal(await turned(await copy("turned.webp", whole(head(8), inner, chunk("EXIF", exif([0x112, 6])), chunk("XMP ", "SECRET!")))), "RightTop")
        await copy("plain.webp", whole(head(12), inner, chunk("EXIF", exif([0x112, 1]).slice(6)), chunk("XMP ", "SECRET!")))
        ok(!(await copyWithoutNotes(save("empty.webp", whole(chunk("XMP ", "SECRET"))), "/tmp/copy-empty.webp")))

        await sh(["magick", "-size", "60x40", "xc:red", "xc:blue", "-loop", "0", "-set", "comment", "SECRET", "/tmp/moving.gif"])
        const moving = await copy("moving.gif", load("/tmp/moving.gif"))
        has(text(moving), "NETSCAPE2.0")
        const gif = load("/tmp/moving.gif")
        const broken = save("broken.gif", file([...gif.slice(0, 13 + 3 * 2 ** ((gif[10] & 7) + 1))], "\x99SECRET"))
        if (await copyWithoutNotes(broken, "/tmp/copy-broken.gif")) ok(!text("/tmp/copy-broken.gif").includes("SECRET"))
        // A drawing gets a size that is big enough for every screen.
        writeText("/tmp/small.svg", '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>')
        ok((await copyWithoutNotes("/tmp/small.svg", "/tmp/big.png")) && (await copyWithoutNotes("/tmp/small.svg", "/tmp/natural.png", true)))
        equal([size("/tmp/big.png"), size("/tmp/natural.png")], [[1920, 1920], [10, 10]])
        // Nothing can be put in the place of a folder.
        GLib.mkdir_with_parents("/tmp/taken.png/x", 0o755)
        ok(!(await copyWithoutNotes("/tmp/base.jpg", "/tmp/taken.png")) && !exists("/tmp/taken.png.unfinished"))
    })
})
