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
})
