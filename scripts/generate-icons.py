#!/usr/bin/env python3
"""Generates the app icon set in ./assets: an original, generic enclosed 4-toolhead printer with "ZR".

Run from the repo root:  python3 scripts/generate-icons.py
Needs Pillow (pip install pillow) and a bold sans font (DejaVu Sans Bold is used by default).
"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "assets")
FONT = os.environ.get("ICON_FONT", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")

BG = (13, 17, 23, 255)          # app background
BODY = (35, 43, 54, 255)
LID = (46, 56, 70, 255)
EDGE = (64, 78, 96, 255)
GLASS = (9, 28, 42, 255)
CYAN = (76, 194, 255, 255)
RAIL = (139, 148, 158, 255)
PLATE = (86, 98, 115, 255)
FILAMENT = [(229, 57, 53, 255), (30, 136, 229, 255), (67, 160, 71, 255), (253, 216, 53, 255)]  # matches the app's default slot colours
WHITE = (255, 255, 255, 255)

SS = 4  # supersampling factor for smooth edges


def draw_printer(size: int, content: float, mono: bool = False) -> Image.Image:
    """Draw the printer on a transparent square canvas. `content` = fraction of the canvas the drawing spans."""
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    k = s * content / 800.0                      # drawing is laid out in an 800 x 800 unit box
    ox = (s - 800 * k) / 2
    oy = (s - 800 * k) / 2

    def P(x, y):
        return (ox + x * k, oy + y * k)

    def rect(x0, y0, x1, y1, fill=None, r=0, outline=None, width=0):
        d.rounded_rectangle([*P(x0, y0), *P(x1, y1)], radius=r * k, fill=fill, outline=outline, width=int(width * k))

    ink = WHITE if mono else None

    # cabinet
    if mono:
        rect(40, 20, 760, 740, fill=None, r=64, outline=ink, width=26)
    else:
        rect(40, 20, 760, 740, fill=BODY, r=64, outline=EDGE, width=8)
        rect(40, 20, 760, 100, fill=LID, r=64)
        rect(40, 70, 760, 100, fill=LID)
        d.line([*P(40, 100), *P(760, 100)], fill=EDGE, width=int(6 * k))

    # glass window
    if mono:
        rect(100, 140, 700, 500, fill=None, r=36, outline=ink, width=20)
    else:
        rect(100, 140, 700, 500, fill=GLASS, r=36, outline=CYAN, width=7)

    # gantry rail and four toolheads
    rect(130, 200, 670, 218, fill=ink or RAIL, r=9)
    for i, x in enumerate((205, 325, 445, 565)):
        colour = ink or FILAMENT[i]
        rect(x, 218, x + 60, 288, fill=colour, r=10)
        d.polygon([P(x + 14, 288), P(x + 46, 288), P(x + 30, 322)], fill=ink or RAIL)

    # build plate and a small print
    rect(130, 440, 670, 466, fill=ink or PLATE, r=8)
    rect(350, 396, 450, 440, fill=ink or CYAN, r=8)

    # front panel with ZR
    font = ImageFont.truetype(FONT, int(170 * k))
    box = d.textbbox((0, 0), "ZR", font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    cx, cy = P(400, 622)
    d.text((cx - tw / 2 - box[0], cy - th / 2 - box[1]), "ZR", font=font, fill=ink or CYAN)

    if not mono:
        d.ellipse([*P(86, 596), *P(110, 620)], fill=(63, 185, 80, 255))      # status LED
        rect(660, 603, 706, 617, fill=EDGE, r=7)                           # vent slot
        rect(660, 633, 706, 647, fill=EDGE, r=7)

    # feet
    if not mono:
        rect(90, 740, 190, 766, fill=EDGE, r=10)
        rect(610, 740, 710, 766, fill=EDGE, r=10)

    return img.resize((size, size), Image.LANCZOS)


def save(img: Image.Image, name: str, flatten_on=None):
    path = os.path.join(OUT, name)
    if flatten_on:
        base = Image.new("RGBA", img.size, flatten_on)
        base.alpha_composite(img)
        img = base.convert("RGB")
    img.save(path, optimize=True)
    print("wrote", os.path.normpath(path), img.size)


def main():
    # Store / launcher icon: printer on the app background, full-bleed square.
    save(draw_printer(1024, 0.80), "icon.png", flatten_on=BG)
    # Android adaptive icon: content kept inside the central safe zone (about 66%).
    save(draw_printer(1024, 0.62), "android-icon-foreground.png")
    save(Image.new("RGBA", (1024, 1024), BG), "android-icon-background.png")
    save(draw_printer(1024, 0.62, mono=True), "android-icon-monochrome.png")
    # Splash and favicon.
    save(draw_printer(1024, 0.80), "splash-icon.png")
    save(draw_printer(96, 0.92).resize((48, 48), Image.LANCZOS), "favicon.png", flatten_on=BG)


if __name__ == "__main__":
    main()
