"""Stacks long-a.png / long-b.png with labels. Usage: longread_sheet.py <in dir> <out.jpg>"""
import sys
from PIL import Image, ImageDraw, ImageFont
d, out = sys.argv[1:3]
f = ImageFont.truetype("/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc", 28)
ims = [Image.open(f"{d}/long-{x}.png").convert("RGB") for x in "ab"]
w, h = ims[0].size
s = Image.new("RGB", (w*2+120, h+110), "#edf1f6"); dr = ImageDraw.Draw(s)
for i, (im, t) in enumerate(zip(ims, ["A 铺满（宽 1140）", "B 内容最宽 760，居中（宽 1140）"])):
    x = 40 + i*(w+40); dr.text((x, 24), t, fill="#1f2937", font=f); s.paste(im, (x, 70))
s.save(out, quality=90)
