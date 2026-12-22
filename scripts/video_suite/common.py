# -*- coding: utf-8 -*-
"""Configuração comum da produção do vídeo de apresentação RoboStorm."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "video_sandbox" / "work_robostorm"
WORK.mkdir(parents=True, exist_ok=True)
SCRATCH = WORK

FFMPEG = r"C:\ffmpeg-7.1.1-full_build\bin\ffmpeg.EXE"
FFPROBE = r"C:\ffmpeg-7.1.1-full_build\bin\ffprobe.EXE"
W, H = 1920, 1080

CHROME_ARGS = [
    "--force-device-scale-factor=1",
    "--use-angle=d3d11",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--enable-webgl",
    "--hide-scrollbars",
]
