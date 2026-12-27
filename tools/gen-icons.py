#!/usr/bin/env python3
"""Generate PWA icons for The Movie Jar (a cozy jar with movie tickets)."""
from PIL import Image, ImageDraw
import os

OUT = "/data/.openclaw/workspace/movie-jar/public"
S = 1024  # supersample, then downscale

CREAM = (255, 246, 236)
LID = (217, 143, 99)
LID_TOP = (231, 168, 120)
GLASS = (251, 253, 255)
GLASS_EDGE = (230, 218, 203)
YEL = (255, 207, 92)
COR = (255, 157, 138)
MINT = (143, 211, 192)
SKY = (111, 168, 240)


def rounded(draw, box, r, fill, outline=None, width=0):
    draw.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)


def make_icon(size, maskable=False):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if maskable:
        # full-bleed background so the icon works as a maskable icon
        d.rectangle([0, 0, S, S], fill=CREAM)
        scale = 0.62
    else:
        # rounded-square background with margin
        m = int(S * 0.06)
        rounded(d, [m, m, S - m, S - m], int(S * 0.22), CREAM)
        scale = 0.66

    # jar geometry (centered), scaled
    jw = int(S * scale * 0.72)
    jh = int(S * scale * 1.0)
    cx, cy = S // 2, S // 2
    x0 = cx - jw // 2
    y0 = cy - jh // 2
    x1 = cx + jw // 2
    y1 = cy + jh // 2

    # lid
    lid_h = int(jh * 0.14)
    lid_w = int(jw * 0.82)
    lx0 = cx - lid_w // 2
    rounded(d, [lx0, y0, lx0 + lid_w, y0 + lid_h], int(lid_h * 0.35), LID_TOP)
    band_h = int(lid_h * 0.5)
    rounded(d, [lx0, y0 + lid_h - band_h, lx0 + lid_w, y0 + lid_h + int(jh*0.03)],
            int(band_h * 0.3), LID)

    # neck ring
    neck_y = y0 + lid_h + int(jh * 0.03)
    neck_h = int(jh * 0.07)
    rounded(d, [x0 + int(jw*0.10), neck_y, x1 - int(jw*0.10), neck_y + neck_h],
            int(neck_h * 0.4), (244, 239, 230))

    # body
    body_y = neck_y + int(neck_h * 0.4)
    rounded(d, [x0, body_y, x1, y1], int(jw * 0.16), GLASS,
            outline=GLASS_EDGE, width=max(3, int(jw * 0.02)))

    # tickets inside (clipped roughly to the body)
    tk = int(jw * 0.42)
    th = int(tk * 0.55)
    tcx = cx
    tcy = y1 - int(jh * 0.26)
    def ticket(cxx, cyy, ang, col):
        t = Image.new("RGBA", (tk, th), (0, 0, 0, 0))
        td = ImageDraw.Draw(t)
        rounded(td, [0, 0, tk - 1, th - 1], int(th * 0.2), col)
        t = t.rotate(ang, expand=True, resample=Image.BICUBIC)
        img.alpha_composite(t, (int(cxx - t.width / 2), int(cyy - t.height / 2)))
    ticket(tcx - int(jw*0.16), tcy + int(jh*0.02), 14, YEL)
    ticket(tcx + int(jw*0.18), tcy + int(jh*0.02), -12, COR)
    ticket(tcx + int(jw*0.01), tcy + int(jh*0.12), 4, MINT)

    # shine
    sh = int(jw * 0.10)
    d.rounded_rectangle([x0 + int(jw*0.10), body_y + int(jh*0.10),
                         x0 + int(jw*0.10) + sh, body_y + int(jh*0.44)],
                        radius=sh // 2, fill=(255, 255, 255, 200))

    return img.resize((size, size), Image.LANCZOS)


os.makedirs(OUT, exist_ok=True)
for sz in (192, 512):
    make_icon(sz).save(f"{OUT}/icon-{sz}.png")
make_icon(180).save(f"{OUT}/apple-touch-icon.png")
make_icon(512, maskable=True).save(f"{OUT}/icon-maskable-512.png")
make_icon(32).save(f"{OUT}/favicon-32.png")
print("wrote icons:", sorted(f for f in os.listdir(OUT) if f.endswith(".png")))
