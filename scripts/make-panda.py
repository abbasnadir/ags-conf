#!/usr/bin/env python3
"""Makes the pictures of the Panda theme out of photos: canes of bamboo, leaves, a walking panda, ears for the clock and the
wallpapers. Where the photos are from is in assets/themes/panda/attribution.txt. Needs ImageMagick.

Usage: scripts/make-panda.py "<folder with the photos>" assets/themes/panda assets/wallpapers
"""
import os, shutil, subprocess, sys, tempfile

PHOTOS, OUT, WALL = sys.argv[1:4]
TMP = tempfile.mkdtemp()
os.makedirs(OUT, exist_ok=True)
GRAY = ["-colorspace", "Gray", "-alpha", "off"]
CUT = ["-alpha", "off", "-compose", "CopyOpacity", "-composite"]
END = ["-depth", "8", "-strip", "-quality", "95"]


def run(*parts):
    subprocess.run(["magick", *map(str, parts)], check=True)


# Pictures are twice as big as they are shown, for screens with a scale. All lengths here are those of the pictures.

# --- bamboo: every cane is cut out of the photo and made straight. Numbers are its corners on the photo at 1500 px.
CANES = {"a": (471, 536, 0, 487, 550, 800), "b": (593, 660, 0, 593, 659, 860), "c": (889, 966, 0, 898, 975, 960), "d": (1141, 1203, 0, 1127, 1181, 660)}
WIDE = 32
for name, (l0, r0, y0, l1, r1, y1) in CANES.items():
    k = 3840 / 1500
    h = round((y1 - y0) * WIDE / ((r0 - l0 + r1 - l1) / 2))
    corners = f"{(l0 + 2) * k},{y0 * k} 0,0 {(r0 - 2) * k},{y0 * k} {WIDE},0 {(r1 - 2) * k},{y1 * k} {WIDE},{h} {(l1 + 2) * k},{y1 * k} 0,{h}"
    # Round: darker at both sides
    run(f"{PHOTOS}/bamboo canes.jpg", "-define", f"distort:viewport={WIDE}x{h}+0+0", "-distort", "Perspective", corners, "+repage", "-modulate", "128,104", "-unsharp", "0x0.8",
        "(", "-size", f"{h}x{WIDE // 2}", "gradient:gray(45%)-white", "(", "+clone", "-flip", ")", "-append", "-rotate", "90", "-level", "0,72%", ")", "-compose", "Multiply", "-composite", *END, f"{TMP}/cane-{name}.png")


def canvas(name, width, height, *parts):
    run("-size", f"{width}x{height}", "xc:none", *parts, *END, f"PNG32:{OUT}/{name}.png")


def put(picture, x, y):
    return (picture, "-geometry", f"{x:+d}{y:+d}", "-compose", "Over", "-composite")


def piece(cane, start, height, narrow=1.0):
    return ("(", f"{TMP}/cane-{cane}.png", "-crop", f"{WIDE}x{height}+0+{start}", "+repage", "-resize", f"{round(WIDE * narrow)}x{height}!", ")")


# The bar: canes next to each other, with gaps of different size: cane, place, how much of it is above the bar, width. The
# picture fits next to itself.
ROW = [("c", 40, 20, 1.0), ("a", 130, 170, 0.86), ("b", 178, 285, 0.94), ("d", 226, 215, 0.8), ("c", 318, 180, 0.9), ("b", 374, 210, 1.0), ("a", 470, 20, 0.92), ("c", 520, 90, 0.82),
       ("d", 612, 150, 0.92), ("b", 664, 232, 0.84), ("a", 752, 200, 1.0), ("c", 806, 130, 0.94), ("b", 906, 10, 0.88), ("d", 954, 90, 0.96)]
run("-size", "1024x120", "xc:none", *(part for cane, x, start, narrow in ROW for part in (*piece(cane, start, 120, narrow), "-geometry", f"+{x}+0", "-compose", "Over", "-composite")), *END, f"PNG32:{OUT}/canes.png")

# Leaves that hang: a twig next to the happy panda, turned so that it points down. These are the edges of its leaves.
LEAVES = [
    "50,290 150,268 230,262 420,272 540,290 640,305 690,312 540,335 470,350 330,356 240,335 150,305",
    "388,272 425,228 560,185 690,162 800,168 900,200 1020,235 1090,275 1110,310 1060,305 960,282 880,250 800,200 690,182 600,196 480,240",
    "100,462 190,415 270,402 400,370 520,325 660,305 820,312 1000,345 900,352 780,335 640,335 540,352 420,392 270,412 190,430",
    "370,485 420,430 540,365 640,340 760,335 900,350 980,350 900,365 720,350 620,385 500,430 400,490",
    "635,487 680,440 820,405 1000,360 1200,338 1320,330 1320,342 1200,348 1060,390 900,420 720,462",
    "965,535 1010,460 1080,400 1200,350 1290,340 1180,385 1080,455",
    "765,397 790,330 830,250 900,205 980,165 1060,165 1130,180 1200,235 1260,290 1270,325 1230,320 1180,265 1120,205 1040,182 940,225 880,290 800,370",
    "820,305 930,300 1000,340 1060,345 900,355",
    "1030,348 1080,318 1200,318 1290,325 1200,342",
    "1068,345 1090,285 1160,250 1260,235 1310,255 1390,318 1370,325 1300,275 1220,255 1140,290 1085,335",
    "1385,110 1450,145 1500,230 1548,310 1515,322 1480,285 1420,200",
    "1355,525 1350,440 1370,335 1460,330 1440,420 1415,510",
    "1465,525 1480,450 1560,350 1630,358 1580,395 1530,480 1495,520",
]
run(f"{PHOTOS}/happy panda.jpg", "-crop", "820x420+2520+1200", "+repage", "-resize", "200%", "(", "-size", "1640x840", "xc:black", "-fill", "white", *(part for leaf in LEAVES for part in ("-draw", f"polygon {leaf}")),
    "-fill", "none", "-stroke", "white", "-strokewidth", "8", "-draw", "polyline 980,356 1200,338 1390,322 1520,330 1640,352", "-morphology", "Erode", "Disk:1.5", "-blur", "0x1.5", *GRAY, ")",
    *CUT, "-modulate", "96,85", "-background", "none", "-rotate", "-90", "-trim", "+repage", f"PNG32:{TMP}/leaves.png")


def leaves(name, height, *turn):
    run(f"{TMP}/leaves.png", *turn, "-trim", "+repage", "-resize", f"x{height}", *END, f"PNG32:{OUT}/{name}.png")


leaves("leaves-1", 280)
leaves("leaves-2", 200, "-flop", "-background", "none", "-rotate", "-8")


def group(name, height, canes):
    """Canes of the bar that are taller than it. They are cut, so one sees into them."""
    parts = []
    left = canes[0][1]
    for cane, x, tall, narrow in canes:
        w = round(WIDE * narrow)
        top, mid = height - tall, x - left + w / 2 - 0.5
        parts += [*piece(cane, 0, tall, narrow), "-geometry", f"+{x - left}+{top}", "-compose", "Over", "-composite"]
        parts += ["-stroke", "none", "-fill", "#8f9b62", "-draw", f"ellipse {mid},{top} {w / 2},{w * 0.17} 0,360", "-fill", "#d9d3a8", "-draw", f"ellipse {mid},{top} {w / 2 - 1.5},{w * 0.17 - 1.2} 0,360",
                  "-fill", "#6d6a45", "-draw", f"ellipse {mid},{top + 0.6} {w / 2 - 6},{w * 0.17 - 2.6} 0,360"]
    canvas(name, (x - left + w + 1) // 2 * 2, height, *parts)


group("group-1", 300, ROW[1:4])
group("group-2", 240, ROW[8:10])

# The small panda walks along the bar.
run(f"{PHOTOS}/walking panda.png", "(", f"{PHOTOS}/walking panda shape.png", "-level", "30%,95%", "-morphology", "Erode", "Disk:1.5", "-blur", "0x0.8", ")", *CUT, "-flop", "-trim", "+repage", "-resize", "400x", *END, f"PNG32:{OUT}/panda.png")

# --- the panda that eats: its left ear, without the head, is also used for the clock and for the right ear, which the photo cuts off
def mask(name, *parts):
    run(*parts, *GRAY, f"{TMP}/{name}.png")
    return f"{TMP}/{name}.png"


def both(name, *masks):
    first, *others = masks
    return mask(name, first, *(part for other in others for part in (other, "-compose", "Multiply", "-composite")))


EAR = ["-crop", "330x350+470+25", "+repage"]
eating, shape = f"{PHOTOS}/panda eating.jpg", f"{PHOTOS}/panda eating shape.png"
ear = both("ear-shape", mask("ear-edge", shape, *EAR, "-level", "30%,95%", "-morphology", "Erode", "Disk:3", "-blur", "0x1.5"),
           mask("ear-dark", eating, *EAR, "-colorspace", "Gray", "-blur", "0x2", "-level", "14%,30%", "-negate"),
           mask("ear-only", "-size", "330x350", "xc:white", "-fill", "black", "-draw", "polygon 330,170 330,350 200,350", "-blur", "0x5"))
run(eating, *EAR, ear, *CUT, f"PNG32:{TMP}/ear.png")

# --- the clock: a white pill with the ears of a panda. Its middle part is stretched as far as the time needs.
run(f"{TMP}/ear.png", "-background", "none", "-rotate", "8", "-trim", "+repage", "-resize", "54x", f"PNG32:{TMP}/small-ear.png")
run("-size", "200x76", "xc:none", *put(f"{TMP}/small-ear.png", 5, 4), "(", f"{TMP}/small-ear.png", "-flop", ")", "-geometry", "+141+4", "-compose", "Over", "-composite", f"PNG32:{TMP}/ears.png")
# A light rim, for dark bars
run(f"{TMP}/ears.png", "-channel", "A", "-morphology", "Dilate", "Disk:1.5", "-blur", "0x1", "-evaluate", "multiply", "0.75", "+channel", "-fill", "white", "-colorize", "100", f"{TMP}/ears.png", "-compose", "Over", "-composite",
    "-fill", "white", "-stroke", "#c9cdc0", "-strokewidth", "1.5", "-draw", "roundrectangle 2,27 197,74 23.5,23.5", *END, f"PNG32:{OUT}/head.png")

names = ("happy panda", "panda eating", "walking panda", "bamboo canes")
with open(f"{PHOTOS}/attribution.txt") as f, open(f"{OUT}/attribution.txt", "w") as to:
    text = f.read()
    head, rows = text[: text.index("File  ")], text[text.index("File  ") :].splitlines()
    to.write(head + "\n".join([rows[0]] + [row for row in rows[1:] if row.startswith(names)]) + "\n")

# --- wallpapers
panda = both("panda", mask("panda-shape", shape, "-level", "30%,95%", "-fill", "white", "-draw", "polygon 1530,1095 1640,1050 1640,1140 1680,1600 1540,1600",
                           "-draw", "polygon 1182,0 1294,0 1312,60 1330,130 1250,120 1172,70", "-morphology", "Erode", "Disk:5", "-blur", "0x2"),
             mask("cut-ear", "-size", "2400x1600", "xc:white", "-fill", "black", "-draw", "polygon 1100,-40 1420,-40 1420,22 1100,22", "-blur", "0x9"))
run(eating, "-modulate", "104,88", "-level", "0,94%,1.12", panda, *CUT, f"PNG32:{TMP}/panda.png")
run(f"{TMP}/ear.png", "-modulate", "104,88", "-flop", "-background", "none", "-rotate", "-36", "-trim", "+repage", "-resize", "225x", f"PNG32:{TMP}/right-ear.png")
run("-size", "2400x1860", "xc:none", *put(f"{TMP}/panda.png", 0, 260), "(", "-size", "2400x1860", "xc:none", "-fill", "#000000a0", "-draw", "polygon 1190,262 1290,262 1316,350 1270,345 1215,318", "-blur", "0x9", ")",
    "-geometry", "+0+0", "-compose", "Atop", "-composite", *put(f"{TMP}/right-ear.png", 1130, 166), f"PNG32:{TMP}/whole.png")
run("-size", "2560x1440", "xc:#fbfcf9", "(", f"{TMP}/whole.png", "-resize", "x1330", ")", "-gravity", "south", "-compose", "Over", "-composite", "-strip", "-quality", "92", f"{WALL}/panda.jpg")
shutil.copy(f"{WALL}/panda.jpg", f"{WALL}/panda-light.jpg")
shutil.rmtree(TMP)
