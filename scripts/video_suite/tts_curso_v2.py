# -*- coding: utf-8 -*-
"""Síntese Edge-TTS da continuação V2 do Curso RoboStorm (pt-BR-ThalitaMultilingualNeural +12%)."""
from __future__ import annotations

import asyncio
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import edge_tts
from mutagen.mp3 import MP3

SUITE_DIR = Path(__file__).resolve().parent
ROOT = SUITE_DIR.parents[1]
if str(SUITE_DIR) not in sys.path:
    sys.path.insert(0, str(SUITE_DIR))

from common import FFMPEG, FFPROBE  # noqa: E402
from music import SR  # noqa: E402
from pronuncia_curso_v2 import BLOCKS_DEF_V2, FINAL_ORDER_V2, auditar_roteiro, fonetico_v2  # noqa: E402

WORK_V2 = ROOT / "video_sandbox" / "work_robostorm_curso_v2"
TTS_DIR = WORK_V2 / "tts"
VOICE = "pt-BR-ThalitaMultilingualNeural"
RATE = "+12%"
PITCH = "+0Hz"


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        text=True,
    ).strip()
    return float(out or 0.0)


def _tts_key(tts_txt: str) -> str:
    return hashlib.sha1(f"{VOICE}|{RATE}|{PITCH}|{tts_txt}".encode("utf-8")).hexdigest()[:12]


async def _synth_one(bid: str, text: str, tts_raw: str | None, sem: asyncio.Semaphore) -> tuple[str, float]:
    tts_txt = fonetico_v2(tts_raw or text)
    mp3 = TTS_DIR / f"{bid}.mp3"
    wav = TTS_DIR / f"{bid}.wav"
    meta = TTS_DIR / f"{bid}.json"
    k = _tts_key(tts_txt)

    if mp3.exists() and wav.exists() and meta.exists():
        m = json.loads(meta.read_text(encoding="utf-8"))
        if m.get("key") == k and m.get("text") == text:
            return bid, float(m["dur"])

    async with sem:
        min_dur = max(1.0, len(tts_txt) / 22.0)
        dur = 0.0
        words_wb: list[dict] = []
        for attempt in range(5):
            words_wb = []
            audio_buf = bytearray()
            comm = edge_tts.Communicate(tts_txt, VOICE, rate=RATE, pitch=PITCH, boundary="WordBoundary")
            try:
                async for chunk in comm.stream():
                    if chunk.get("type") == "audio":
                        audio_buf.extend(chunk["data"])
                    elif chunk.get("type") == "WordBoundary":
                        words_wb.append({
                            "t0": round(chunk["offset"] / 1e7, 3),
                            "dur": round(chunk["duration"] / 1e7, 3),
                            "w": chunk.get("text", ""),
                        })
                mp3.write_bytes(bytes(audio_buf))
                dur = float(MP3(mp3).info.length)
            except Exception as exc:
                print(f"  [TTS] erro {bid} ({attempt}): {exc.__class__.__name__}", flush=True)
                await asyncio.sleep(2 + attempt * 2)
                continue
            if dur >= min_dur:
                break
            print(f"  [TTS] retry {bid}: {dur:.2f}s < {min_dur:.2f}s", flush=True)

    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", str(mp3), "-ar", str(SR), "-ac", "2", str(wav)], check=True)
    dur_wav = probe_duration(wav)
    meta.write_text(json.dumps({"id": bid, "key": k, "text": text, "tts": tts_txt, "dur": dur_wav, "words": words_wb}, ensure_ascii=False, indent=2), encoding="utf-8")
    return bid, dur_wav


async def run_all_tts() -> dict[str, float]:
    TTS_DIR.mkdir(parents=True, exist_ok=True)
    erros = auditar_roteiro(BLOCKS_DEF_V2)
    if erros:
        raise ValueError("Roteiro V2 com termos proibidos:\n" + "\n".join(erros))
    sem = asyncio.Semaphore(4)
    tasks = []
    for mod in FINAL_ORDER_V2:
        for b in BLOCKS_DEF_V2[mod]:
            tasks.append(_synth_one(b["id"], b["text"], b.get("tts"), sem))
    results = await asyncio.gather(*tasks)
    out = dict(results)
    total = sum(out.values())
    print(f"[TTS V2] {len(out)} frases sintetizadas · total voz = {total:.1f}s")
    for k in sorted(out):
        print(f"  {k}: {out[k]:.2f}s")
    return out


if __name__ == "__main__":
    asyncio.run(run_all_tts())
