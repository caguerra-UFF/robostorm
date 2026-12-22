"""Folha de contato: extrai quadros a cada N s de um MP4 e monta mosaicos 4×4 (com o tempo escrito).

Uso: python sheet.py video.mp4 [passo_s] [inicio_s] [fim_s]
"""
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from common import FFMPEG, FFPROBE, SCRATCH

video = Path(sys.argv[1])
step = float(sys.argv[2]) if len(sys.argv) > 2 else 5
t0 = float(sys.argv[3]) if len(sys.argv) > 3 else 0
dur = float(subprocess.run([FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)],
                           capture_output=True, text=True).stdout.strip())
t1 = float(sys.argv[4]) if len(sys.argv) > 4 else dur
out = SCRATCH / "sheets" / video.stem
out.mkdir(parents=True, exist_ok=True)
for f in out.glob("*.png"):
    f.unlink()
fnt = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 26)
times = []
t = t0
while t < t1:
    times.append(t)
    t += step
tiles = []
for t in times:
    raw = subprocess.run([FFMPEG, "-loglevel", "error", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1",
                          "-vf", "scale=480:270", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True).stdout
    im = Image.open(__import__("io").BytesIO(raw)).convert("RGB")
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 92, 32], fill=(0, 0, 0))
    d.text((6, 1), f"{int(t // 60)}:{t % 60:04.1f}", font=fnt, fill=(255, 255, 0))
    tiles.append(im)
for k in range(0, len(tiles), 16):
    sheet = Image.new("RGB", (480 * 4, 270 * 4), (30, 30, 30))
    for i, im in enumerate(tiles[k:k + 16]):
        sheet.paste(im, ((i % 4) * 480, (i // 4) * 270))
    p = out / f"sheet_{k // 16:02d}.png"
    sheet.save(p)
    print(p)
