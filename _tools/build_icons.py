# -*- coding: utf-8 -*-
"""生成 tabBar 图标与页面内小图标（无外网字体依赖，纯线条绘制）"""
import math
import os
from PIL import Image, ImageDraw

DST = r"C:\Users\123123\Doubao\chats\2026-12-24\new-chat-3\点菜App-小程序\img\icon"
os.makedirs(DST, exist_ok=True)

GREY = (154, 141, 133, 255)
ORANGE = (192, 87, 60, 255)
DARK = (43, 35, 32, 255)
SUB = (138, 124, 116, 255)

S = 4  # 超采样倍数


def canvas(size):
    im = Image.new("RGBA", (size * S, size * S), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def save(im, path, size):
    im.resize((size, size), Image.LANCZOS).save(path, "PNG", optimize=True)


def line(d, p1, p2, color, w):
    d.line([p1, p2], fill=color, width=int(w))


def rounded(d, box, r, color, w=0, fill=None):
    d.rounded_rectangle(box, radius=r, outline=color, width=int(w), fill=fill)


def tab_icons(name, draw_fn, size=81):
    for suffix, color in (("", GREY), ("-on", ORANGE)):
        im, d = canvas(size)
        draw_fn(d, color, size * S)
        save(im, os.path.join(DST, "%s%s.png" % (name, suffix)), size)


def menu_glyph(d, color, s):
    u = s / 24.0
    # 盘子：两圈
    d.ellipse([3 * u, 3 * u, 21 * u, 21 * u], outline=color, width=int(1.7 * u))
    d.ellipse([8 * u, 8 * u, 16 * u, 16 * u], outline=color, width=int(1.7 * u))
    # 叉子
    line(d, (2 * u, 6 * u), (2 * u, 11 * u), color, 1.7 * u)


def dice_glyph(d, color, s):
    u = s / 24.0
    rounded(d, [4 * u, 4 * u, 20 * u, 20 * u], 4 * u, color, 1.7 * u)
    for cx, cy in ((9, 9), (15, 9), (9, 15), (15, 15)):
        d.ellipse([(cx - 1.2) * u, (cy - 1.2) * u, (cx + 1.2) * u, (cy + 1.2) * u], fill=color)


def doc_glyph(d, color, s):
    u = s / 24.0
    rounded(d, [4 * u, 3 * u, 20 * u, 21 * u], 3 * u, color, 1.7 * u)
    for y in (8, 12, 16):
        line(d, (8 * u, y * u), ((16 if y != 16 else 13) * u, y * u), color, 1.7 * u)


def grid_glyph(d, color, s):
    u = s / 24.0
    for x, y in ((3, 3), (14, 3), (3, 14), (14, 14)):
        rounded(d, [x * u, y * u, (x + 7) * u, (y + 7) * u], 2 * u, color, 1.7 * u)


tab_icons("menu", menu_glyph)
tab_icons("random", dice_glyph)
tab_icons("orders", doc_glyph)
tab_icons("manage", grid_glyph)


# ---------- 页面内小图标 ----------
def small(name, draw_fn, color, size=48):
    im, d = canvas(size)
    draw_fn(d, color, size * S)
    save(im, os.path.join(DST, "%s.png" % name), size)


def cart_glyph(d, color, s):
    u = s / 24.0
    pts = [(2, 4), (4.5, 4), (6.6, 14.6), (18, 14.6), (20, 7.4), (5.3, 7.4)]
    for i in range(len(pts) - 1):
        line(d, (pts[i][0] * u, pts[i][1] * u), (pts[i + 1][0] * u, pts[i + 1][1] * u), color, 1.8 * u)
    for cx in (9.5, 17):
        d.ellipse([(cx - 1.3) * u, (19 - 1.3) * u, (cx + 1.3) * u, (20.3) * u], fill=color)


def search_glyph(d, color, s):
    u = s / 24.0
    d.ellipse([4 * u, 4 * u, 17 * u, 17 * u], outline=color, width=int(2 * u))
    line(d, (16 * u, 16 * u), (20 * u, 20 * u), color, 2 * u)


def back_glyph(d, color, s):
    u = s / 24.0
    line(d, (15 * u, 5 * u), (8 * u, 12 * u), color, 2 * u)
    line(d, (8 * u, 12 * u), (15 * u, 19 * u), color, 2 * u)


def plus_glyph(d, color, s):
    u = s / 24.0
    line(d, (12 * u, 5 * u), (12 * u, 19 * u), color, 2 * u)
    line(d, (5 * u, 12 * u), (19 * u, 12 * u), color, 2 * u)


def share_glyph(d, color, s):
    u = s / 24.0
    rounded(d, [3 * u, 8 * u, 14 * u, 21 * u], 2.5 * u, color, 1.8 * u)
    line(d, (12 * u, 15 * u), (20 * u, 7 * u), color, 1.8 * u)
    line(d, (15 * u, 5 * u), (20 * u, 5 * u), color, 1.8 * u)
    line(d, (20 * u, 5 * u), (20 * u, 10 * u), color, 1.8 * u)


small("cart", cart_glyph, DARK)
small("search", search_glyph, SUB)
small("back", back_glyph, DARK)
small("plus", plus_glyph, DARK)
small("share", share_glyph, ORANGE)

print("图标已生成:", len(os.listdir(DST)), "个")
for f in sorted(os.listdir(DST)):
    print(" ", f, os.path.getsize(os.path.join(DST, f)), "B")
