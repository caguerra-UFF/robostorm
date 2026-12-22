# -*- coding: utf-8 -*-
"""Síntese de voz Edge-TTS (pt-BR-ThalitaMultilingualNeural) + timestamps WordBoundary."""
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
if str(SUITE_DIR) not in sys.path:
    sys.path.insert(0, str(SUITE_DIR))

from common import FFMPEG, FFPROBE, WORK  # noqa: E402
from music import SR  # noqa: E402
from pronuncia_robostorm import BLOCKS_DEF, FINAL_ORDER, auditar_roteiro, fonetico_robostorm  # noqa: E402

TTS_DIR = WORK / "tts"
VOICE = "pt-BR-ThalitaMultilingualNeural"
PITCH = "+0Hz"

BLOCK_RATES = {
    "b1_abertura": "+12%",
    "b2_codigo_lab": "+13%",
    "b3_pista_infinita": "+13%",
    "b4_area_ml": "+13%",
    "b5_evolucao_duelo": "+13%",
    "b6_estatisticas": "+13%",
    "b7_vantagens_fim": "+11%",
}


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            FFPROBE, "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out or 0.0)


def _tts_key(tts_txt: str, rate: str) -> str:
    return hashlib.sha1(f"{VOICE}|{rate}|{PITCH}|{tts_txt}".encode("utf-8")).hexdigest()[:12]


async def _synth_one(bid: str, text: str, tts_raw: str | None, rate: str, sem: asyncio.Semaphore) -> tuple[str, float]:
    tts_txt = fonetico_robostorm(tts_raw or text)
    mp3 = TTS_DIR / f"{bid}.mp3"
    wav = TTS_DIR / f"{bid}.wav"
    meta = TTS_DIR / f"{bid}.json"
    k = _tts_key(tts_txt, rate)

    if mp3.exists() and wav.exists() and meta.exists():
        m = json.loads(meta.read_text(encoding="utf-8"))
        if m.get("key") == k and m.get("text") == text and m.get("rate") == rate:
            return bid, float(m["dur"])

    async with sem:
        min_dur = max(1.0, len(tts_txt) / 22.0)
        dur = 0.0
        words_wb: list[dict] = []
        for attempt in range(5):
            words_wb = []
            audio_buf = bytearray()
            comm = edge_tts.Communicate(tts_txt, VOICE, rate=rate, pitch=PITCH, boundary="WordBoundary")
            try:
                async for chunk in comm.stream():
                    ctype = chunk.get("type")
                    if ctype == "audio":
                        audio_buf.extend(chunk["data"])
                    elif ctype == "WordBoundary":
                        words_wb.append({
                            "t0": round(chunk["offset"] / 1e7, 3),
                            "dur": round(chunk["duration"] / 1e7, 3),
                            "w": chunk.get("text", ""),
                        })
                mp3.write_bytes(bytes(audio_buf))
                dur = float(MP3(mp3).info.length)
            except Exception as exc:
                print(f"  [TTS] falha {bid} ({attempt}): {exc.__class__.__name__}: {exc}", flush=True)
                await asyncio.sleep(2 + attempt * 2)
                continue
            if dur >= min_dur:
                break
            print(f"  [TTS] retentativa {bid}: {dur:.2f}s < {min_dur:.2f}s", flush=True)

    if not mp3.exists() or dur <= 0.2:
        raise RuntimeError(f"Falha definitiva ao sintetizar {bid}")

    subprocess.run(
        [FFMPEG, "-y", "-loglevel", "error", "-i", str(mp3), "-ar", str(SR), "-ac", "2", str(wav)],
        check=True,
    )
    dur_wav = probe_duration(wav)
    meta.write_text(
        json.dumps(
            {"key": k, "rate": rate, "text": text, "tts": tts_txt, "dur": dur_wav, "words": words_wb},
            ensure_ascii=False,
            indent=1,
        ),
        encoding="utf-8",
    )
    print(f"[TTS] {bid:8s} ({rate}): {dur_wav:5.2f}s  [{len(words_wb)} palavras]", flush=True)
    return bid, dur_wav


async def run_all_tts() -> dict[str, float]:
    TTS_DIR.mkdir(parents=True, exist_ok=True)
    viol = auditar_roteiro(BLOCKS_DEF)
    if viol:
        raise RuntimeError(f"Roteiro violou regras: {viol}")

    sem = asyncio.Semaphore(4)
    tasks = []
    for bname in FINAL_ORDER:
        rate = BLOCK_RATES[bname]
        for b in BLOCKS_DEF[bname]:
            tasks.append(_synth_one(b["id"], b["text"], b.get("tts"), rate, sem))
    pairs = await asyncio.gather(*tasks)
    durs = {bid: d for bid, d in pairs}
    (WORK / "durations.json").write_text(json.dumps(durs, ensure_ascii=False, indent=2), encoding="utf-8")

    tot = sum(durs.values())
    print(f"\n[TTS] Total falado puro: {tot:.2f}s ({int(tot // 60)}m {tot % 60:04.1f}s)", flush=True)
    return durs


if __name__ == "__main__":
    asyncio.run(run_all_tts())
