"""앱 아이콘(청록 바탕 위 봉투)을 그린다. pip install pillow"""
import pathlib
from PIL import Image, ImageDraw
H = pathlib.Path(__file__).resolve().parent
im = Image.new("RGB", (1024, 1024), "#12707f")
d = ImageDraw.Draw(im)
d.rounded_rectangle((192, 312, 832, 712), 24, fill="#fffdf4", outline="#fffdf4", width=36)
d.line([(210, 336), (512, 560), (814, 336)], fill="#c22f1f", width=36, joint="curve")
for n in (192, 512):
    im.resize((n, n), Image.LANCZOS).save(H / f"data/icon-{n}.png")
