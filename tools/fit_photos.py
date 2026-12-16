"""Make every event photo the same size WITHOUT cutting it up.

Usage: python3 fit_photos.py <event|bubble> <out_dir> <photo> [<photo> ...]

  event  -> 900 x 1200 (3:4 portrait, the shape the Events tickets and viewer use)
            * a photo that is already about 3:4 is only resized (a sliver trimmed at most);
            * any other photo (landscape, square, tall 2:3, posters) is shown WHOLE in the
              middle, and the space around it is filled with a soft, blurred, slightly
              darkened copy of the same photo, so nothing is cropped and there are no flat bars.
  cover  -> 900 x 1200 centre crop, ONLY for the small ticket preview on the Events page
            (pick a photo that crops well, e.g. 4:3 or taller; the viewer still uses the "event" versions).
  bubble -> 480 x 480 square (Memories bubbles), centre crop.

Output: high-quality JPEG (quality 86, progressive), about 100-250 KB each.
Needs Python 3 + Pillow (pip install pillow).
"""
import sys
from pathlib import Path
from PIL import Image, ImageOps, ImageFilter, ImageEnhance

EVENT = (900, 1200)
BUBBLE = (480, 480)
NEAR = 0.03          # within 3% of 3:4 counts as "already 3:4"


def load(src):
    return ImageOps.exif_transpose(Image.open(src)).convert("RGB")


def event(im):
    W, H = EVENT
    ar, target = im.width / im.height, W / H
    if abs(ar - target) / target <= NEAR:
        return ImageOps.fit(im, EVENT, Image.LANCZOS, centering=(0.5, 0.45))
    # background: the same photo, covering the frame, blurred and toned down
    bg = ImageOps.fit(im, (W // 4, H // 4), Image.LANCZOS)
    bg = bg.filter(ImageFilter.GaussianBlur(6)).resize(EVENT, Image.LANCZOS)
    bg = ImageEnhance.Brightness(bg).enhance(0.62)
    bg = Image.blend(bg, Image.new("RGB", EVENT, (77, 14, 19)), 0.18)   # a touch of WES maroon
    # foreground: the whole photo, as large as fits
    scale = min(W / im.width, H / im.height)
    fg = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    bg.paste(fg, ((W - fg.width) // 2, (H - fg.height) // 2))
    return bg


def main():
    kind, out = sys.argv[1], Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for p in map(Path, sys.argv[3:]):
        im = load(p)
        if kind == "event":
            res = event(im)
        elif kind == "cover":
            res = ImageOps.fit(im, EVENT, Image.LANCZOS, centering=(0.5, 0.45))
        else:
            res = ImageOps.fit(im, BUBBLE, Image.LANCZOS, centering=(0.5, 0.42))
        dst = out / (p.stem + ".jpg")
        res.save(dst, "JPEG", quality=86, optimize=True, progressive=True)
        print(f"{p.name} ({im.width}x{im.height}) -> {dst.name} ({dst.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
