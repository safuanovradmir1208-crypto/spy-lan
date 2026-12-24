#!/usr/bin/env python3
"""Генератор иконок приложения «Шпион».

Требует Pillow:  pip install pillow
Запуск из папки spy-lan:  python3 tools/make_icons.py
"""

import math
import os
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter

SIZE = 1024          # итоговая координатная сетка
SS = 2               # суперсэмплинг
W = SIZE * SS
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "icons")


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def vertical_gradient(size, top, bottom):
    img = Image.new("RGB", (1, size))
    px = img.load()
    for y in range(size):
        px[0, y] = lerp(top, bottom, y / (size - 1))
    return img.resize((size, size))


def soft_glow(canvas, cx, cy, rx, ry, color, blur, alpha):
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    s = SS
    d.ellipse(((cx - rx) * s, (cy - ry) * s, (cx + rx) * s, (cy + ry) * s), fill=color + (alpha,))
    layer = layer.filter(ImageFilter.GaussianBlur(blur * s))
    return Image.alpha_composite(canvas, layer)


def cubic(p0, p1, p2, p3, n=44):
    pts = []
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def star_points(cx, cy, r_out, r_in, points=4, rotation=-math.pi / 2):
    pts = []
    for i in range(points * 2):
        r = r_out if i % 2 == 0 else r_in
        a = rotation + i * math.pi / points
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def rgb_mask(mask, size):
    return mask.resize((size, size), Image.Resampling.LANCZOS)


def build_icon():
    s = SS
    base = vertical_gradient(W, (28, 44, 102), (7, 11, 28)).convert("RGBA")

    base = soft_glow(base, 180, 170, 330, 330, (15, 118, 110), 160, 150)
    base = soft_glow(base, 880, 880, 320, 320, (159, 18, 57), 165, 120)
    base = soft_glow(base, 512, 600, 330, 280, (255, 190, 80), 130, 55)
    base = soft_glow(base, 512, 420, 260, 220, (139, 92, 246), 120, 55)

    # Снежинки-точки по краям
    rng = random.Random(11)
    snow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(snow)
    for _ in range(70):
        x = rng.randint(46, 978)
        y = rng.randint(46, 978)
        if 170 < x < 854 and 220 < y < 860:
            continue
        r = rng.choice([2, 2, 3, 4, 5]) * s
        a = rng.randint(45, 140)
        sd.ellipse((x * s - r, y * s - r, x * s + r, y * s + r), fill=(226, 238, 255, a))
    base = Image.alpha_composite(base, snow)

    # ---------------- Шляпа ----------------
    # Маска полей
    brim_mask = Image.new("L", (W, W), 0)
    bd = ImageDraw.Draw(brim_mask)
    bd.ellipse((170 * s, 560 * s, 854 * s, 706 * s), fill=255)

    # Маска тульи (сглаженный силуэт федоры с двумя пиками)
    crown_pts = []
    crown_pts += cubic((304, 604), (314, 480), (352, 326), (430, 286))
    crown_pts += cubic((430, 286), (462, 270), (488, 300), (512, 352))
    crown_pts += cubic((512, 352), (536, 300), (562, 270), (594, 286))
    crown_pts += cubic((594, 286), (672, 326), (710, 480), (720, 604))
    crown_pts.append((304, 604))
    crown_mask = Image.new("L", (W, W), 0)
    cd = ImageDraw.Draw(crown_mask)
    cd.polygon([(x * s, y * s) for x, y in crown_pts], fill=255)

    hat_mask = ImageChops.lighter(brim_mask, crown_mask)

    # Заливка шляпы золотым градиентом
    hat_grad = vertical_gradient(W, (255, 238, 182), (230, 150, 36)).convert("RGBA")
    # Небольшой тёплый блик сверху
    hat_grad = soft_glow(hat_grad, 400, 380, 120, 190, (255, 255, 255), 55, 70)
    base.paste(hat_grad, (0, 0), hat_mask)

    # Мягкая тень под тульёй на полях
    shadow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    shd = ImageDraw.Draw(shadow)
    shd.ellipse((282 * s, 588 * s, 742 * s, 668 * s), fill=(70, 40, 5, 150))
    shadow = shadow.filter(ImageFilter.GaussianBlur(10 * s))
    shadow.putalpha(ImageChops.multiply(shadow.getchannel("A"), brim_mask))
    base = Image.alpha_composite(base, shadow)

    # Повторно накладываем тулью поверх тени
    crown_grad = vertical_gradient(W, (255, 236, 173), (240, 170, 52)).convert("RGBA")
    base.paste(crown_grad, (0, 0), crown_mask)

    # Лёгкий блик слева на тулье
    highlight = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    hd = ImageDraw.Draw(highlight)
    hd.ellipse((340 * s, 320 * s, 418 * s, 580 * s), fill=(255, 255, 255, 70))
    highlight = highlight.filter(ImageFilter.GaussianBlur(16 * s))
    highlight.putalpha(ImageChops.multiply(highlight.getchannel("A"), crown_mask))
    base = Image.alpha_composite(base, highlight)

    # Тёмная лента на тулье (обрезана по силуэту тульи)
    band = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    bdr = ImageDraw.Draw(band)
    bdr.rectangle((0, 528 * s, W, 604 * s), fill=(17, 24, 52, 255))
    band = Image.alpha_composite(band, Image.new("RGBA", (W, W), (0, 0, 0, 0)))
    bdr2 = ImageDraw.Draw(band)
    bdr2.rectangle((0, 528 * s, W, 538 * s), fill=(94, 234, 212, 190))
    band.putalpha(ImageChops.multiply(band.getchannel("A"), crown_mask))
    base = Image.alpha_composite(base, band)

    # Блик на полях слева
    brim_hl = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    bhl = ImageDraw.Draw(brim_hl)
    bhl.ellipse((228 * s, 590 * s, 470 * s, 628 * s), fill=(255, 255, 255, 85))
    brim_hl = brim_hl.filter(ImageFilter.GaussianBlur(7 * s))
    brim_hl.putalpha(ImageChops.multiply(brim_hl.getchannel("A"), brim_mask))
    base = Image.alpha_composite(base, brim_hl)

    # ---------------- Очки ----------------
    lenses = [(286, 722, 484, 832), (540, 722, 738, 832)]
    radius = 46
    frame_grad = vertical_gradient(W, (125, 244, 224), (32, 191, 167)).convert("RGBA")

    # Дужки
    temples = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    td = ImageDraw.Draw(temples)
    td.line([(300 * s, 758 * s), (212 * s, 730 * s)], fill=(80, 228, 206, 255), width=19 * s)
    td.line([(724 * s, 758 * s), (812 * s, 730 * s)], fill=(80, 228, 206, 255), width=19 * s)
    for cx, cy in [(212, 730), (812, 730), (300, 758), (724, 758)]:
        rr = 9.5 * s
        td.ellipse((cx * s - rr, cy * s - rr, cx * s + rr, cy * s + rr), fill=(80, 228, 206, 255))
    base = Image.alpha_composite(base, temples)

    # Оправа
    frame_mask = Image.new("L", (W, W), 0)
    fd = ImageDraw.Draw(frame_mask)
    for box in lenses:
        fd.rounded_rectangle(tuple(v * s for v in box), radius=radius * s, fill=255)
    base.paste(frame_grad, (0, 0), frame_mask)

    # Линзы (внутри оправы)
    inset = 17
    lens_mask = Image.new("L", (W, W), 0)
    ld = ImageDraw.Draw(lens_mask)
    inner_boxes = []
    for x1, y1, x2, y2 in lenses:
        ib = (x1 + inset, y1 + inset, x2 - inset, y2 - inset)
        inner_boxes.append(ib)
        ld.rounded_rectangle(tuple(v * s for v in ib), radius=(radius - inset) * s, fill=255)
    lens_grad = vertical_gradient(W, (23, 34, 78), (6, 10, 24)).convert("RGBA")
    base.paste(lens_grad, (0, 0), lens_mask)

    # Переносица
    bridge = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    brd = ImageDraw.Draw(bridge)
    brd.arc((480 * s, 744 * s, 544 * s, 786 * s), 200, 340, fill=(80, 228, 206, 255), width=17 * s)
    base = Image.alpha_composite(base, bridge)

    # Блики на линзах
    glint = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glint)
    gd.ellipse((324 * s, 756 * s, 368 * s, 774 * s), fill=(255, 255, 255, 125))
    gd.ellipse((578 * s, 756 * s, 622 * s, 774 * s), fill=(255, 255, 255, 125))
    gd.ellipse((350 * s, 788 * s, 362 * s, 800 * s), fill=(255, 255, 255, 90))
    gd.ellipse((604 * s, 788 * s, 616 * s, 800 * s), fill=(255, 255, 255, 90))
    glint = glint.filter(ImageFilter.GaussianBlur(2.2 * s))
    glint.putalpha(ImageChops.multiply(glint.getchannel("A"), lens_mask))
    base = Image.alpha_composite(base, glint)

    # ---------------- Искры ----------------
    sparks = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    spd = ImageDraw.Draw(sparks)
    for cx, cy, r, a, col in [
        (196, 310, 15, 215, (255, 224, 140)),
        (830, 250, 11, 170, (125, 244, 224)),
        (866, 500, 13, 170, (255, 224, 140)),
        (162, 520, 10, 140, (125, 244, 224)),
        (786, 620, 8, 130, (255, 224, 140)),
        (232, 860, 7, 110, (255, 224, 140)),
    ]:
        spd.polygon([(x * s, y * s) for x, y in star_points(cx, cy, r, r * 0.24, points=4, rotation=0)],
                    fill=col + (a,))
    base = Image.alpha_composite(base, sparks)

    return base.convert("RGB").resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    icon = build_icon()
    targets = {
        "icon-512.png": 512,
        "icon-192.png": 192,
        "apple-touch-icon.png": 180,
        "favicon-32.png": 32,
    }
    for name, size in targets.items():
        resized = icon.resize((size, size), Image.Resampling.LANCZOS)
        path = os.path.join(OUT, name)
        resized.save(path, "PNG", optimize=True)
        print("saved", path, f"{size}x{size}")


if __name__ == "__main__":
    main()
