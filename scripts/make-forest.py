#!/usr/bin/env python3
"""Makes the pictures of the Forest theme: moss and algae for the bars, vines, shrubs, ferns and clover out of photos of
single leaves, mushrooms, dead twigs, and the wallpapers out of a photo of a forest. Where the photos are from is in assets/themes/forest/attribution.txt. Needs pycairo,
ImageMagick and ffmpeg.

Usage: scripts/make-forest.py "<folder with the photos>" assets/themes/forest assets/wallpapers
"""
import math, os, random, re, shutil, subprocess, sys, tempfile
import cairo

PHOTOS, OUT, WALL = sys.argv[1:4]
TMP = tempfile.mkdtemp()
os.makedirs(OUT, exist_ok=True)
run = lambda *a: subprocess.run(a, check=True, capture_output=True, text=True).stdout

# Pictures are twice as big as they are shown, for screens with a scale. All lengths here are those of the pictures.


def sprites(name, smallest, grade):
    """Every plant on a photo as a picture of its own, from left to right and top to bottom"""
    sheet = f"{TMP}/{name}.png"
    run("magick", f"{PHOTOS}/{name}.png", f"{PHOTOS}/{name} shape.png", "-alpha", "off", "-compose", "CopyOpacity", "-composite", "-resize", "1024x1024", *grade, sheet)
    found = run("magick", sheet, "-alpha", "extract", "-threshold", "45%", "-define", "connected-components:verbose=true", "-connected-components", "8", "null:")
    places = [tuple(map(int, m)) for m in re.findall(r"(\d+)x(\d+)\+(\d+)\+(\d+) \S+ \d+ \S*(?:255|white)", found)]
    list_ = []
    for i, (w, h, x, y) in enumerate(sorted((p for p in places if p[0] * p[1] >= smallest), key=lambda p: (p[3] // 200, p[2]))):
        file = f"{TMP}/{name}-{i}.png"
        run("magick", sheet, "-crop", f"{w}x{h}+{x}+{y}", "+repage", "-type", "TrueColorAlpha", "-depth", "8", "PNG32:" + file)
        list_.append(cairo.ImageSurface.create_from_png(file))
    return list_


class Canvas:
    def __init__(self, width, height):
        self.image = cairo.ImageSurface(cairo.FORMAT_ARGB32, width, height)
        self.c = cairo.Context(self.image)
        self.width, self.height = width, height

    def leaf(self, leaf, x, y, size, angle, base, dark=0.0, squeeze=1.0, shadow=0.35):
        """`angle` is where the tip points, 90 is down. `base` is where the stem is on the photo, and where its tip points there."""
        bx, by, points = base
        scale = size / max(leaf.get_width(), leaf.get_height())
        for dx, dy, black in ([(4, 6, shadow)] if shadow else []) + [(0, 0, None)]:
            c = self.c
            c.save()
            c.translate(x + dx, y + dy)
            c.rotate(math.radians(angle - points))
            # Leaves that are turned away look narrower.
            c.scale(scale * (squeeze if points == 90 or points == -90 else 1), scale * (squeeze if points == 0 else 1))
            c.translate(-bx * leaf.get_width(), -by * leaf.get_height())
            if black is None:
                c.set_source_surface(leaf, 0, 0)
                c.get_source().set_filter(cairo.FILTER_BEST)
                c.paint()
                c.set_source_rgba(0.02, 0.05, 0.05, dark)
            else:
                c.set_source_rgba(0, 0.02, 0.02, black)
            c.mask_surface(leaf, 0, 0)
            c.restore()

    def stem(self, points, width, color=(0.20, 0.17, 0.11)):
        c = self.c
        c.set_line_cap(cairo.LINE_CAP_ROUND)
        for i, ((x1, y1), (x2, y2)) in enumerate(zip(points, points[1:])):
            c.set_line_width(max(1.2, width * (1 - 0.7 * i / len(points))))
            c.set_source_rgba(*color, 1)
            c.move_to(x1, y1)
            c.line_to(x2, y2)
            c.stroke()

    def along(self, picture, points, width, dark=0.0, flip=False):
        """Bends a long leaf, whose stem is at the bottom of the photo, along a line that starts at its stem."""
        c, w, h = self.c, picture.get_width(), picture.get_height()
        n = len(points) - 1
        for i in range(n):
            (x1, y1), (x2, y2) = points[i], points[i + 1]
            length = math.hypot(x2 - x1, y2 - y1)
            top, part = h * (1 - (i + 1) / n), h / n
            c.save()
            c.translate(x1, y1)
            c.rotate(math.atan2(y2 - y1, x2 - x1) + math.pi / 2)
            c.scale((-1 if flip else 1) * width / w, length / part)
            c.rectangle(-w / 2, -part - 1.5, w, part + 3)
            c.clip()
            c.set_source_surface(picture, -w / 2, -part - top)
            c.get_source().set_filter(cairo.FILTER_BEST)
            c.paint()
            if dark:
                c.set_source_rgba(0.02, 0.05, 0.05, dark)
                c.mask_surface(picture, -w / 2, -part - top)
            c.restore()

    def save(self, name, *more):
        self.image.flush()
        self.image.write_to_png(f"{TMP}/{name}.png")
        run("magick", f"{TMP}/{name}.png", *more, "-strip", "-quality", "95", f"{OUT}/{name}.png")


# A bit darker and cooler than in the sun, like under trees
ivy = sprites("ivy leaves", 6000, ["-modulate", "60,50,110"])
old = sprites("old ivy leaves", 6000, ["-modulate", "56,62,106"])
ferns = [f for f in sprites("fern", 9000, ["-modulate", "70,56,112"]) if f.get_height() > 2.5 * f.get_width()]
clover = sprites("clover", 9000, ["-modulate", "66,48,112"])
moss = sprites("moss", 1500, ["-modulate", "66,48,112"])
bush = sprites("shrub leaves", 9000, ["-modulate", "36,88,113"])
green, yellow = ivy[:7], ivy[7:]
three = [s for s in clover if 0.8 < s.get_width() / s.get_height() < 1.25][:3]

RIGHT, UP = (0.1, 0.5, 0), (0.5, 0.97, -90)


def ivy_leaf(r):
    return (r.choice(old), UP) if r.random() < 0.3 else (r.choice(yellow), RIGHT) if r.random() < 0.05 else (r.choice(green), RIGHT)


def strand(name, length, size, seed, sway=16):
    """Ivy that hangs: it starts in a cluster, and its leaves get smaller towards the tip."""
    r = random.Random(seed)
    width = int(size * 3.4)
    canvas = Canvas(width, length)
    phase, turn = r.random() * 6, r.choice((-1, 1))
    line = [(width / 2 + turn * sway * math.sin(phase + t * 5.2) * t, 14 + t * (length - size * 0.7 - 14)) for t in (i / 60 for i in range(61))]
    canvas.stem(line, 5)
    leaves = []
    y, side = 0.0, 1
    while y < 1:
        x0, y0 = line[min(60, int(y * 60))]
        s = size * (1 - 0.58 * y) * r.uniform(0.78, 1.12)
        leaves.append((r.random(), x0, y0, s, 90 - side * r.uniform(18, 74), 0.95 - 0.25 * r.random()))
        side = -side
        y += s * r.uniform(0.34, 0.5) / length
    leaves.append((1, *line[-1], size * 0.42, 90 + r.uniform(-15, 15), 1))
    for i in range(4):
        leaves.append((r.random() * 0.6, width / 2 + r.uniform(-0.6, 0.6) * size, r.uniform(8, 26), size * r.uniform(0.8, 1.05), 90 + r.uniform(-60, 60), 0.9))
    for depth, x, y, s, angle, squeeze in sorted(leaves):
        leaf, base = ivy_leaf(r)
        canvas.leaf(leaf, x, y, s, angle, base, dark=0.48 * (1 - depth), squeeze=squeeze)
    canvas.save(name)


def shrub(name, width, height, size, seed, hangs):
    """A bush of thin branches with many small leaves. It stands on the bar, or hangs from it."""
    r = random.Random(seed)
    canvas = Canvas(width, height)
    down = 1 if hangs else -1
    root = -4 if hangs else height + 4
    leaves = []

    def grow(x, y, angle, length, thick, deep):
        points = [(x, y)]
        for _ in range(12):
            angle += r.uniform(-7, 7) + (90 * down - angle) * (0.02 if hangs else -0.005)
            x, y = x + math.cos(math.radians(angle)) * length / 12, y + math.sin(math.radians(angle)) * length / 12
            points.append((x, y))
        canvas.stem(points, thick, (0.16, 0.14, 0.09))
        for i in range(3 if deep == 0 else 1, 13, 1 if deep else 3):
            px, py = points[i]
            for side in (-1, 1):
                leaves.append((r.random(), px, py, size * r.uniform(0.6, 1.05), angle + side * r.uniform(30, 75)))
        leaves.append((1, x, y, size * 0.8, angle))
        if deep < 2:
            for i in (4, 7, 10):
                grow(*points[i], angle + r.choice((-1, 1)) * r.uniform(24, 52), length * r.uniform(0.42, 0.6), thick * 0.55, deep + 1)

    stems = max(3, width // 90)
    for i in range(stems):
        t = (i + 0.5) / stems * 2 - 1
        grow(width * (0.5 + t * 0.26), root, 90 * down - t * 38 * down, height * (0.74 - 0.26 * abs(t)) * r.uniform(0.75, 0.95), 5, 0)
    for depth, x, y, s, angle in sorted(leaves):
        if size * 0.95 < x < width - size * 0.95 and size * 0.95 < (y if not hangs else height - y):
            canvas.leaf(r.choice(bush[-2:]), x, y, s, angle, UP, dark=0.62 * (1 - depth), squeeze=r.uniform(0.5, 0.95), shadow=0.2)
    canvas.save(name)


def twig(name, width, height, seed, leafy=3):
    """A dead twig with some moss and a few last leaves. It comes from the upper right corner."""
    r = random.Random(seed)
    canvas = Canvas(width, height * 2)
    tips = []

    def grow(x, y, angle, length, thick, deep):
        points = [(x, y)]
        for _ in range(16):
            angle += r.uniform(-11, 11)
            x, y = x + math.cos(math.radians(angle)) * length / 16, y + math.sin(math.radians(angle)) * length / 16
            points.append((x, y))
        for dx, dy, color in ((1, 2, (0.07, 0.06, 0.05)), (0, 0, (0.21, 0.18, 0.14)), (-0.2 * thick, -0.22 * thick, (0.36, 0.33, 0.26))):
            w = thick if color[0] < 0.3 else thick * 0.35
            canvas.stem([(px + dx, py + dy) for px, py in points], w, color)
        tips.append((x, y, angle))
        if deep < 3:
            for i in ((5, 8, 11, 14) if deep == 0 else (6, 11)):
                side = 1 if (i + deep) % 2 else -1
                grow(*points[i], angle + side * r.uniform(28, 58), length * r.uniform(0.3, 0.52), thick * 0.55, deep + 1)
        if deep == 0:
            for px, py in points[2:12]:
                if r.random() < 0.75:
                    canvas.leaf(r.choice(moss), px, py - thick * 0.2, r.uniform(16, 30), r.uniform(-130, -50), (0.5, 0.95, -90), dark=0.25 * r.random(), shadow=0)

    grow(width + 6, height * 0.7, 168, width * 0.72, 11, 0)
    for x, y, angle in r.sample(tips, leafy):
        canvas.leaf(r.choice(old), x, y, r.uniform(34, 46), r.uniform(60, 120), UP, dark=0.2, squeeze=0.7)
    canvas.save(name, "-trim", "+repage")


def noise(name, width, height, blur, seed, flat=False):
    """Clouds that fit together at the left and right edge"""
    size = f"{width}x1" if flat else f"{width}x{height}"
    run("magick", "-seed", str(seed), "-size", size, "xc:gray50", "+noise", "Random", "-colorspace", "Gray", "-virtual-pixel", "tile", "-blur", f"0x{blur}", "-auto-level",
        "-resize", f"{width}x{height}!", f"{TMP}/{name}.png")
    return f"{TMP}/{name}.png"


def moss_on_bar(name, height, seed, down):
    """Moss that is thick at the edge of the bar and thins out over it, with algae in between that let the wallpaper through"""
    big, small = noise("big", 2048, height, 26, seed), noise("small", 2048, height, 4, seed + 1)
    edge = f"(j/{height})" if down else f"(1-j/{height})"
    run("magick", big, small, "-fx", f"min(1,max(0,(u*0.75+v*0.42+pow({edge},2.2)*0.75-0.78)*4.5))", f"{TMP}/moss.png")
    run("magick", big, small, "-fx", f"min(1,max(0,(1-u)*0.75+v*0.5-0.45))*0.6", f"{TMP}/algae.png")
    cover("algae", "xc:#2c4a1e", height)
    cover("moss", f"tile:{TMP}/ground.png", height)
    run("magick", f"{TMP}/algae-layer.png", f"{TMP}/moss-layer.png", "-compose", "Over", "-composite", "-strip", f"{OUT}/{name}.png")


def cover(shape, ground, height):
    """The ground where the shape is, darker towards its edges, so that it looks thick"""
    run("magick", "-size", f"2048x{height}", ground, "-type", "TrueColor", "(", f"{TMP}/{shape}.png", "-blur", "0x5", "-level", "5%,95%", "+level", "12%,100%", ")", "-compose", "Multiply", "-composite", f"{TMP}/lit.png")
    run("magick", f"{TMP}/lit.png", f"{TMP}/{shape}.png", "-alpha", "off", "-compose", "CopyOpacity", "-composite", "-type", "TrueColorAlpha", f"PNG32:{TMP}/{shape}-layer.png")


def moss_edge(name, height, seed, down):
    """Moss that hangs over the lower edge of the bar, or stands on the upper one"""
    long, thin = noise("long", 2048, height, 20, seed, True), noise("thin", 2048, height, 3, seed + 1, True)
    way = f"(j/{height})" if down else f"(1-j/{height})"
    run("magick", long, thin, "-fx", f"min(1,max(0,(pow(u,1.4)*0.6+v*0.42-0.08-{way})*7))", f"{TMP}/edge.png")
    cover("edge", f"tile:{TMP}/ground.png", height)
    shutil.copy(f"{TMP}/edge-layer.png", f"{OUT}/{name}.png")


def mushrooms(name, photo, height, *look):
    run("magick", f"{PHOTOS}/{photo}.jpg", f"{PHOTOS}/{photo} shape.png", "-alpha", "off", "-compose", "CopyOpacity", "-composite", "-trim", "+repage", *look,
        "-resize", f"x{height}", "-depth", "8", "-strip", "-quality", "95", f"{OUT}/{name}.png")


def fern(name, width, height, fronds, seed, lean=0.0):
    """Fronds that rise from one place and bend down at their tips"""
    r = random.Random(seed)
    canvas = Canvas(width, height)
    root = (width * (0.5 - lean * 0.3), height + 6)
    plan = []
    for i in range(fronds):
        t = (i + 0.5) / fronds * 2 - 1 + lean
        plan.append((abs(t) + r.uniform(0, 0.5), t + r.uniform(-0.08, 0.08), r.uniform(0.82, 1.0)))
    for k, (depth, t, long) in enumerate(sorted(plan, reverse=True)):
        top = height * long * (1 - 0.42 * abs(t) ** 1.6)
        end = (root[0] + t * width * 0.47, height - top * (0.86 - 0.42 * abs(t)))
        bend = (root[0] + t * width * 0.16, height - top * 1.12)
        points = []
        for j in range(41):
            u = j / 40
            points.append(tuple((1 - u) ** 2 * a + 2 * u * (1 - u) * b + u * u * c for a, b, c in zip(root, bend, end)))
        canvas.along(ferns[(k + seed) % len(ferns)], points, height * r.uniform(0.17, 0.21), dark=0.42 * (1 - k / fronds), flip=r.random() < 0.5)
    canvas.save(name)


def clovers(name, width, height, count, seed):
    """Clover between moss"""
    r = random.Random(seed)
    canvas = Canvas(width, height)
    for i in range(int(width / 9)):
        m = r.choice(moss)
        x = r.uniform(12, width - 12)
        rise = 1 - abs(x / width * 2 - 1) ** 2
        s = height * r.uniform(0.22, 0.36) * (0.45 + 0.55 * rise)
        canvas.leaf(m, x, height + 4, s, -90 + r.uniform(-28, 28), (0.5, 0.95, -90), dark=0.35 * r.random(), shadow=0)
    plan = sorted((r.uniform(0.35, 0.88), (i + 0.5) / count) for i in range(count))
    for k, (high, place) in enumerate(reversed(plan)):
        x = width * (0.1 + 0.8 * place)
        y = height * (1 - high * (1 - 0.4 * abs(place * 2 - 1) ** 2))
        foot = width / 2 + (x - width / 2) * 0.72
        canvas.stem([(foot + (x - foot) * (u / 14) ** 1.6, height - (height - y) * u / 14) for u in range(15)], 4, (0.25, 0.33, 0.16))
        canvas.leaf(r.choice(three), x, y, height * r.uniform(0.27, 0.36), r.uniform(-120, -60), (0.5, 0.5, -90), dark=0.32 * (1 - k / count), squeeze=r.uniform(0.6, 0.95), shadow=0.25)
    canvas.save(name)


run("magick", f"{PHOTOS}/moss ground.png", "-modulate", "76,50,103", "-sigmoidal-contrast", "5x30%", "-resize", "82%", f"{TMP}/ground.png")
moss_on_bar("moss-top", 120, 5, True)
moss_on_bar("moss-bottom", 120, 9, False)
moss_edge("edge-top", 52, 14, True)
moss_edge("edge-bottom", 30, 21, False)
run("magick", f"{PHOTOS}/stone.png", "-crop", "640x160+120+400", "+repage", "-modulate", "62,60,105", "-strip", "-quality", "95", f"{OUT}/stone.png")
strand("vine-1", 420, 52, 3)
strand("vine-2", 270, 46, 8)
strand("vine-3", 560, 54, 14)
strand("vine-4", 340, 48, 30)
shrub("shrub-1", 330, 190, 44, 4, True)
shrub("shrub-2", 420, 230, 46, 12, True)
shrub("shrub-3", 300, 170, 42, 7, False)
fern("fern-big", 620, 330, 11, 2)
fern("fern-small", 380, 210, 8, 5, 0.15)
clovers("clover", 330, 130, 7, 4)
mushrooms("mushrooms-1", "fairy helmets", 170, "-modulate", "78,60,100")
mushrooms("mushrooms-2", "bonnets", 210, "-crop", "100%x82%+0+0", "+repage", "-modulate", "72,52,100")
twig("twig-1", 640, 300, 3)
twig("twig-2", 520, 260, 11, 2)
twig("twig-3", 420, 200, 19, 2)
shutil.copy(f"{PHOTOS}/attribution.txt", OUT)

# --- wallpapers


def forest(name, turn, *look):
    view = f"v360=input=e:output=flat:h_fov=82:v_fov=52.1:yaw={turn}:pitch=9:w=2560:h=1440:interp=lanczos"
    run("ffmpeg", "-v", "error", "-y", "-i", f"{PHOTOS}/misty pines.jpg", "-vf", view, f"{TMP}/view.png")
    run("magick", f"{TMP}/view.png", *look, "-attenuate", "0.02", "+noise", "Gaussian", "-strip", "-quality", "90", f"{WALL}/{name}.jpg")


# Dusk: darker, green and blue, with the light in the mist
forest("forest", -92, "-modulate", "100,72", "-sigmoidal-contrast", "4x62%", "-fill", "#1d3a36", "-tint", "0",
       "(", "+clone", "-fill", "#16302c", "-colorize", "100", ")", "-compose", "SoftLight", "-composite", "-channel", "R", "-evaluate", "multiply", "0.84", "-channel", "G", "-evaluate", "multiply", "0.98", "-channel", "B", "-evaluate", "multiply", "0.92", "+channel",
       "(", "-size", "2560x1440", "radial-gradient:none-#030807", "-channel", "A", "-evaluate", "multiply", "0.8", "+channel", ")", "-compose", "Over", "-composite")
forest("forest-light", -92, "-modulate", "106,78", "-fill", "#f4f1e2", "-colorize", "12")
shutil.rmtree(TMP)
