# -*- coding: utf-8 -*-
"""把原型用的 webp 素材转成小程序可用的 jpg（压缩到主包容量内）"""
import os
from PIL import Image

SRC = r"C:\Users\123123\Doubao\chats\2026-12-24\new-chat-3\点菜App\assets\img"
DST = r"C:\Users\123123\Doubao\chats\2026-12-24\new-chat-3\点菜App-小程序\img"

os.makedirs(DST, exist_ok=True)
os.makedirs(os.path.join(DST, "dish"), exist_ok=True)


def conv(src_path, dst_path, size, quality=72):
    im = Image.open(src_path).convert("RGBA")
    bg = Image.new("RGB", im.size, (255, 255, 255))
    bg.paste(im, mask=im.split()[3])
    bg = bg.resize((size, size), Image.LANCZOS)
    bg.save(dst_path, "JPEG", quality=quality, optimize=True, progressive=False)
    return os.path.getsize(dst_path)


total = 0
n = 0
for f in sorted(os.listdir(SRC)):
    if not f.endswith(".webp"):
        continue
    total += conv(os.path.join(SRC, f), os.path.join(DST, f[:-5] + ".jpg"), 128, 72)
    n += 1

dish_total = 0
dn = 0
for f in sorted(os.listdir(os.path.join(SRC, "dish"))):
    if not f.endswith(".webp"):
        continue
    dish_total += conv(os.path.join(SRC, "dish", f), os.path.join(DST, "dish", f[:-5] + ".jpg"), 360, 76)
    dn += 1

print("icons: %d 个, %.0f KB" % (n, total / 1024))
print("dish : %d 个, %.0f KB" % (dn, dish_total / 1024))
print("合计: %.0f KB" % ((total + dish_total) / 1024))
