"""Draws the wallpapers that come with the themes. Needs numpy and Pillow.

Usage: python3 scripts/make-wallpapers.py assets/wallpapers
"""
import sys
import numpy as np
from PIL import Image

W, H, S = 2560, 1440, 2  # S = supersampling, for smooth ridges
OUT = sys.argv[1]


def rgb(h):
    return np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], float) / 255


def ramp(t, stops):
    """Gradient through `stops`, blurred so the stops don't show up as bands."""
    pos = np.linspace(0, 1, 1024)
    kernel = np.exp(-(np.linspace(-2.5, 2.5, 301) ** 2))
    kernel /= kernel.sum()
    marks = np.linspace(0, 1, len(stops))
    out = np.empty(t.shape + (3,))
    for c in range(3):
        line = np.interp(pos, marks, [rgb(s)[c] for s in stops])
        line = np.convolve(np.pad(line, 150, mode="edge"), kernel, mode="valid")
        out[..., c] = np.interp(np.clip(t, 0, 1), pos, line)
    return out


def noise(x, seed, octaves, rough):
    rng = np.random.default_rng(seed)
    y, amp, freq = np.zeros_like(x), 1.0, 1.0
    for _ in range(octaves):
        pts = rng.uniform(-1, 1, 4096)
        p = x * freq + rng.uniform(0, 1000)
        i = np.floor(p).astype(int)
        f = p - i
        f = f * f * (3 - 2 * f)
        y += amp * (pts[i % 4096] * (1 - f) + pts[(i + 1) % 4096] * f)
        amp *= rough
        freq *= 2.1
    return y


def scene(name, sky, layers, seed, octaves, rough, freq, height, sun=None, stars=0):
    w, h = W * S, H * S
    yy = np.linspace(0, 1, H)[:, None] * np.ones((1, W))
    xx = np.linspace(0, W / H, W)[None, :] * np.ones((H, 1))
    img = ramp(yy / 0.8, sky)
    if stars:
        rng = np.random.default_rng(seed)
        for _ in range(stars):
            x, y, b = rng.integers(2, W - 2), int(rng.power(0.7) * H * 0.55) + 2, rng.uniform(0.15, 0.8) ** 2
            img[y, x] += b
            if b > 0.35:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    img[y + dy, x + dx] += b * 0.35
    if sun:
        cx, cy, r, color, glow = sun
        d = np.hypot(xx - cx * W / H, yy - cy)
        halo = np.exp(-(d / glow) ** 1.1)[..., None] * 0.55
        img = img * (1 - halo) + rgb(color) * halo
        disc = np.clip((r - d) * H / 1.6 + 0.5, 0, 1)[..., None]
        img = img * (1 - disc) + rgb(color) * disc
    x = np.arange(w) / h
    n = len(layers)
    rows = np.arange(h)[:, None]
    for i, color in enumerate(layers):
        k = i / max(1, n - 1)
        base = height + (0.97 - height) * k**1.15
        ridge = base - noise(x * freq * (1.25 - 0.55 * k), seed * 100 + i, octaves, rough) * (0.075 + 0.02 * k)
        mask = np.clip(rows - ridge[None, :] * h + 0.5, 0, 1).reshape(H, S, W, S).mean((1, 3))[..., None]
        soft = np.convolve(np.pad(ridge.reshape(W, S).mean(1), 200, mode="edge"), np.ones(401) / 401, mode="valid")
        depth = np.clip((yy - soft[None, :]) / 0.3, 0, 1)[..., None]
        top = rgb(color)
        below = rgb(layers[min(n - 1, i + 1)]) if i < n - 1 else top * 0.82
        fill = top * (1 - depth * 0.55) + (below * 0.45 + rgb(sky[-1]) * 0.55 if i < n - 1 else below) * depth * 0.55
        img = img * (1 - mask) + fill * mask
    rng = np.random.default_rng(1)
    img += (rng.random((H, W, 1)) - rng.random((H, W, 1))) / 255 * 1.2  # hides banding
    Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype("uint8")).save(f"{OUT}/{name}.jpg", quality=93, subsampling=0)


dunes = dict(octaves=2, rough=0.35, freq=1.1)
hills = dict(octaves=4, rough=0.42, freq=1.5)
peaks = dict(octaves=8, rough=0.5, freq=1.7)

scene("midnight", ["#0b1026", "#1b2550", "#3d4f8f", "#8a93c9"], ["#4a5a98", "#34427a", "#232e5a", "#161e3f", "#0c1228"], 11, **peaks, height=0.56, sun=(0.72, 0.3, 0.045, "#eef0ff", 0.22), stars=420)
scene("catppuccin", ["#181825", "#313150", "#7a5f9a", "#f0a5b5"], ["#8a6b9c", "#65527f", "#463c60", "#2d2842", "#1a1828"], 5, **hills, height=0.6, sun=(0.3, 0.52, 0.07, "#fad9d5", 0.3), stars=160)
scene("tokyo-night", ["#13141f", "#1f2340", "#3f4a86", "#bb7fb5"], ["#565a94", "#3d4478", "#2a305a", "#1c203c", "#121420"], 23, **peaks, height=0.6, sun=(0.5, 0.5, 0.085, "#ff9e9e", 0.28), stars=260)
scene("nord", ["#2e3440", "#4c5f7a", "#88a9bf", "#dfe8ee"], ["#9db6c8", "#7593ab", "#54708a", "#3d5167", "#2b3543"], 31, **peaks, height=0.5)
scene("gruvbox", ["#3a2a20", "#8f4a26", "#dd8a3a", "#f7cf7a"], ["#c97f3c", "#9c5a30", "#6e4128", "#452c20", "#28201a"], 44, **dunes, height=0.58, sun=(0.66, 0.46, 0.09, "#fdeab8", 0.3))
scene("rose-pine", ["#191724", "#2c2540", "#6b4a6f", "#e8a9a0"], ["#7d5877", "#5b4463", "#40344f", "#2a2439", "#181622"], 58, **dunes, height=0.62, sun=(0.24, 0.44, 0.06, "#f8d9cb", 0.3), stars=120)
scene("everforest", ["#4a5a57", "#7f9a86", "#b9c79a", "#ecdfb4"], ["#a3b58d", "#7f9a77", "#5d7a62", "#415a4e", "#2a3a37"], 67, **hills, height=0.46, sun=(0.62, 0.3, 0.055, "#fbf3d2", 0.34))
scene("kanagawa", ["#1a1a24", "#2b3550", "#5f7ba6", "#d8c9b0"], ["#6f88ab", "#4c638a", "#34476a", "#232f4a", "#161922"], 72, **dunes, height=0.55, sun=(0.75, 0.4, 0.08, "#e07a6a", 0.2))
scene("latte", ["#c9d7f5", "#dfe0f7", "#f3dcea", "#fbeee6"], ["#d9cdf0", "#c0b8ea", "#a8a6e2", "#8f97d8", "#7a87cb"], 83, **dunes, height=0.55, sun=(0.3, 0.36, 0.07, "#fffaf2", 0.3))
scene("rose-dawn", ["#f7e4dc", "#f9e3d5", "#f8d5c8", "#fbeadb"], ["#efc4b8", "#e2a8a4", "#cd8f97", "#b07c93", "#8d6d8c"], 95, **hills, height=0.55, sun=(0.7, 0.36, 0.075, "#fffdf8", 0.3))
scene("midnight-light", ["#c3d0f3", "#d5def8", "#e8e6f8", "#fbf3f2"], ["#c6d0ec", "#a9b8e2", "#8c9fd6", "#7389c8", "#5c73b5"], 11, **peaks, height=0.56, sun=(0.72, 0.3, 0.05, "#fffdf6", 0.26))
scene("tokyo-night-light", ["#c6d2f0", "#dad6f0", "#f1d3de", "#fbe3dc"], ["#c8bfe0", "#aaa8d6", "#8c93c8", "#717db6", "#5a689f"], 23, **peaks, height=0.6, sun=(0.5, 0.5, 0.085, "#ffb3ab", 0.28))
scene("nord-light", ["#cfdbe6", "#dfe8ef", "#ecf1f5", "#f6f8fa"], ["#d3dfe8", "#b7c9d8", "#98b0c5", "#7c97b0", "#647f9a"], 31, **peaks, height=0.5)
scene("gruvbox-light", ["#f3dca6", "#f8e4b0", "#fbeec6", "#fdf5da"], ["#eccf94", "#deb36f", "#cb9450", "#b1763b", "#8f5c30"], 44, **dunes, height=0.58, sun=(0.66, 0.46, 0.09, "#fffbea", 0.3))
scene("everforest-light", ["#d3e2d4", "#e2ead2", "#f2efd6", "#fcf6e2"], ["#cfdcb8", "#b3c99c", "#95b285", "#789a72", "#5e8063"], 67, **hills, height=0.46, sun=(0.62, 0.3, 0.055, "#fffdf0", 0.34))
scene("kanagawa-light", ["#c3d2dc", "#dcdfd2", "#efe6c4", "#f8efcf"], ["#c5cfc9", "#a3b7c0", "#829db2", "#6782a0", "#516b8b"], 72, **dunes, height=0.55, sun=(0.75, 0.4, 0.08, "#e88c76", 0.2))
scene("oled-light", ["#ffffff", "#ffffff", "#fbfcfd", "#f1f4f8"], ["#eef1f6", "#e4e9f0", "#d8dfe9", "#ccd5e2", "#bfcad9"], 12, **peaks, height=0.62)
scene("oled", ["#000000", "#000000", "#04060c", "#0e1524"], ["#0d1320", "#0a0f1a", "#070b13", "#04070c", "#000000"], 12, **peaks, height=0.62, stars=300)
