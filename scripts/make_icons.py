"""Generate the app icons: Pygga, the round lilac mascot, on a cream background.

Usage: python3 scripts/make_icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

OUT_DIR = Path(__file__).resolve().parent.parent / "icons"
SIZES = (180, 192, 512)
SCALE = 4  # supersampling factor for smooth edges

BACKGROUND = (255, 247, 240)
BODY = (196, 178, 245)
BODY_DEEP = (164, 143, 230)
CHEEK = (255, 169, 156)
INK = (58, 47, 60)
WHITE = (255, 255, 255)


def make_icon(size: int) -> Image.Image:
    big = size * SCALE
    image = Image.new("RGB", (big, big), BACKGROUND)
    draw = ImageDraw.Draw(image)

    def circle(cx: float, cy: float, rx: float, color: tuple, ry: float | None = None) -> None:
        ry = rx if ry is None else ry
        draw.ellipse(((cx - rx) * big, (cy - ry) * big, (cx + rx) * big, (cy + ry) * big), fill=color)

    # Everything stays inside the central 80% so the maskable icon is not cropped.
    circle(0.30, 0.25, 0.085, BODY_DEEP)
    circle(0.70, 0.25, 0.085, BODY_DEEP)
    circle(0.50, 0.53, 0.33, BODY, ry=0.335)
    circle(0.31, 0.58, 0.048, CHEEK)
    circle(0.69, 0.58, 0.048, CHEEK)
    for eye_x in (0.39, 0.61):
        circle(eye_x, 0.49, 0.036, INK, ry=0.044)
        circle(eye_x + 0.012, 0.475, 0.013, WHITE)
    draw.arc((0.44 * big, 0.50 * big, 0.56 * big, 0.61 * big), start=25, end=155, fill=INK, width=int(0.022 * big))
    return image.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT_DIR.mkdir(exist_ok=True)
    for size in SIZES:
        make_icon(size).save(OUT_DIR / f"icon-{size}.png", optimize=True)
        print(f"wrote icons/icon-{size}.png")


if __name__ == "__main__":
    main()
