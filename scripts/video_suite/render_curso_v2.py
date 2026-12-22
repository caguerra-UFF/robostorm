# -*- coding: utf-8 -*-
"""Renderizador e montador do Curso RoboStorm V2 (emenda a continuação RL GPU + Atualizações ao vídeo original)."""
from __future__ import annotations

import json
import re
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.ndimage import uniform_filter1d

SUITE_DIR = Path(__file__).resolve().parent
ROOT = SUITE_DIR.parents[1]
if str(SUITE_DIR) not in sys.path:
    sys.path.insert(0, str(SUITE_DIR))

from common import CHROME_ARGS, FFMPEG, FFPROBE, H, W  # noqa: E402
from music import SR, make_music  # noqa: E402
from pronuncia_curso_v2 import BLOCKS_DEF_V2, FINAL_ORDER_V2, TERMOS_PROIBIDOS, limpar_texto_legenda  # noqa: E402
from tts_curso_v2 import TTS_DIR, WORK_V2, probe_duration  # noqa: E402

ORIG_MP4 = ROOT / "output" / "videos" / "robostorm_curso_completo" / "RoboStorm_Curso_Completo.mp4"
ORIG_SRT = ROOT / "output" / "videos" / "robostorm_curso_completo" / "RoboStorm_Curso_Completo.srt"
CUT_ORIG_S = 338.0  # logo após legenda 87 (00:05:37,628), antes do fechamento antigo

OUT_DIR = ROOT / "output" / "videos" / "robostorm_curso_completo_v2"
OUT_MP4 = OUT_DIR / "RoboStorm_Curso_Completo_V2.mp4"
OUT_SRT = OUT_DIR / "RoboStorm_Curso_Completo_V2.srt"
SCENES_HTML_URI = (SUITE_DIR / "cenas_curso_v2.html").as_uri()

BLOCKS_DIR = WORK_V2 / "blocks"
FPS = 30
PRE_PAD = 0.35

ENC_VIDEO = [
    "-c:v", "h264_nvenc",
    "-preset", "p5",
    "-rc", "vbr",
    "-cq", "20",
    "-b:v", "0",
    "-g", "60",
    "-bf", "0",
    "-colorspace", "bt709",
    "-color_primaries", "bt709",
    "-color_trc", "bt709",
    "-color_range", "tv",
]
ENC_AUDIO = ["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2"]


def _sec_to_srt(sec: float) -> str:
    ms = int(round(max(0.0, sec) * 1000))
    h = ms // 3_600_000
    ms %= 3_600_000
    m = ms // 60_000
    ms %= 60_000
    s = ms // 1000
    ms %= 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def _wrap_two_lines(text: str, max_len: int = 42) -> str:
    words = text.strip().split()
    lines: list[str] = []
    cur = ""
    for w in words:
        if not cur:
            cur = w
        elif len(cur) + 1 + len(w) <= max_len:
            cur += " " + w
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    if len(lines) <= 2:
        return "\n".join(lines)
    return lines[0] + "\n" + " ".join(lines[1:])


def _split_sentence_cues(text: str, t0: float, t1: float) -> list[tuple[float, float, str]]:
    """Divide uma frase longa em blocos curtos (máx 2 linhas x 42 chars, 1–7s)."""
    clean = limpar_texto_legenda(text)
    words = clean.split()
    chunks: list[str] = []
    cur = ""
    for w in words:
        cand = (cur + " " + w).strip()
        if len(cand) <= 80:
            cur = cand
        else:
            chunks.append(cur)
            cur = w
    if cur:
        chunks.append(cur)
    if not chunks:
        return []
    total_chars = max(1, sum(len(c) for c in chunks))
    dur = max(0.5, t1 - t0)
    cues: list[tuple[float, float, str]] = []
    cursor = t0
    for idx, ch in enumerate(chunks):
        span = dur * (len(ch) / total_chars)
        end = t1 if idx == len(chunks) - 1 else min(t1, cursor + span)
        cues.append((cursor, end, _wrap_two_lines(ch, 42)))
        cursor = end
    return cues


def build_v2_timeline() -> tuple[list[dict], list[tuple[float, float, str]], float]:
    """Constrói timeline de cenas e legendas para a continuação V2 (relativo a t=0)."""
    scenes: list[dict] = []
    cues: list[tuple[float, float, str]] = []
    audio_events: list[tuple[float, Path, float]] = []
    t = PRE_PAD
    for mod in FINAL_ORDER_V2:
        for b in BLOCKS_DEF_V2[mod]:
            wav = TTS_DIR / f"{b['id']}.wav"
            meta = json.loads((TTS_DIR / f"{b['id']}.json").read_text(encoding="utf-8"))
            dur = float(meta["dur"])
            pause = float(b.get("pause", 0.7))
            sc_t0 = t - (PRE_PAD if not scenes else 0.0)
            sc_t1 = t + dur + pause
            scenes.append({
                "id": b["id"],
                "scene": b["scene"],
                "t0": sc_t0,
                "t1": sc_t1,
            })
            audio_events.append((t, wav, dur))
            cues.extend(_split_sentence_cues(b["text"], t, t + dur))
            t = sc_t1
    return scenes, cues, audio_events, t


def render_v2_video_silent(scenes: list[dict], total_s: float, out_mp4: Path) -> Path:
    from playwright.sync_api import sync_playwright

    n_frames = max(2, int(round(total_s * FPS)))
    print(f"[VIDEO V2] Renderizando {n_frames} quadros ({total_s:.2f}s) de cenas_curso_v2.html ...", flush=True)
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel="chrome", headless=True, args=CHROME_ARGS)
        pg = br.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
        pg.goto(SCENES_HTML_URI, wait_until="load")
        pg.wait_for_function("window.__ready === true")
        pg.evaluate("document.fonts.ready")

        ff = subprocess.Popen(
            [
                FFMPEG, "-v", "error", "-y",
                "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-",
                "-vf", "fade=t=in:st=0:d=0.40,fade=t=out:st=" + f"{max(0.0, total_s - 0.60):.3f}" + ":d=0.60,scale=1920:1080:out_color_matrix=bt709:out_range=tv,format=yuv420p",
                *ENC_VIDEO, str(out_mp4),
            ],
            stdin=subprocess.PIPE,
        )
        sc_idx = 0
        for k in range(n_frames):
            t = k / FPS
            while sc_idx + 1 < len(scenes) and t >= scenes[sc_idx]["t1"]:
                sc_idx += 1
            sc = scenes[sc_idx]
            p = (t - sc["t0"]) / max(0.01, sc["t1"] - sc["t0"])
            pg.evaluate("([id, p]) => window.renderScene(id, p)", [sc["scene"], p])
            ff.stdin.write(pg.screenshot(type="jpeg", quality=92))
            if k > 0 and k % 600 == 0:
                print(f"  quadro {k}/{n_frames} ({t:.1f}s)", flush=True)
        ff.stdin.close()
        if ff.wait() != 0:
            raise RuntimeError("ffmpeg falhou ao renderizar vídeo silencioso V2")
        br.close()
    return out_mp4


def mix_v2_audio(audio_events: list[tuple[float, Path, float]], total_s: float, out_wav: Path) -> Path:
    n_samples = int(round(total_s * SR))
    voice = np.zeros((n_samples, 2), dtype=np.float32)
    for t0, wav_path, _ in audio_events:
        sr_w, data = wavfile.read(str(wav_path))
        if data.dtype == np.int16:
            arr = data.astype(np.float32) / 32768.0
        elif data.dtype == np.int32:
            arr = data.astype(np.float32) / 2147483648.0
        else:
            arr = data.astype(np.float32)
        if arr.ndim == 1:
            arr = np.column_stack([arr, arr])
        i0 = int(round(t0 * SR))
        i1 = min(n_samples, i0 + arr.shape[0])
        if i1 > i0:
            voice[i0:i1] += arr[: i1 - i0]

    # Música contínua com ducking sob a voz
    music_raw = make_music(total_s)
    if music_raw.shape[0] < n_samples:
        pad = np.zeros((n_samples - music_raw.shape[0], 2), dtype=np.float32)
        music = np.vstack([music_raw, pad])
    else:
        music = music_raw[:n_samples].astype(np.float32)

    env = uniform_filter1d(np.abs(voice).mean(axis=1), size=int(0.18 * SR))
    duck = np.where(env > 0.015, 0.075, 0.19).astype(np.float32)
    duck = uniform_filter1d(duck, size=int(0.25 * SR))
    # fades musica
    fi = min(n_samples, int(0.8 * SR))
    fo = min(n_samples, int(1.6 * SR))
    duck[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
    duck[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)

    mix = np.clip(voice * 0.96 + music * duck[:, None], -0.99, 0.99)
    pcm = (mix * 32767.0).astype(np.int16)
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    return out_wav


def write_srt_v2_only(cues: list[tuple[float, float, str]], out_path: Path) -> None:
    lines = []
    for idx, (t0, t1, txt) in enumerate(cues, start=1):
        lines.append(f"{idx}\n{_sec_to_srt(t0)} --> {_sec_to_srt(t1)}\n{txt}\n")
    out_path.write_text("\n".join(lines), encoding="utf-8")


def merge_srt(orig_srt: Path, cues_v2: list[tuple[float, float, str]], offset_s: float, out_srt: Path) -> None:
    raw = orig_srt.read_text(encoding="utf-8")
    blocks = re.split(r"\n\s*\n", raw.strip())
    kept = []
    for b in blocks:
        ls = b.strip().splitlines()
        if len(ls) >= 3 and ls[0].strip().isdigit():
            idx = int(ls[0].strip())
            if idx <= 87:
                kept.append(b.strip())
    start_idx = 88
    for i, (t0, t1, txt) in enumerate(cues_v2):
        kept.append(f"{start_idx + i}\n{_sec_to_srt(offset_s + t0)} --> {_sec_to_srt(offset_s + t1)}\n{txt}")
    full = "\n\n".join(kept) + "\n"
    out_srt.write_text(full, encoding="utf-8")


def burn_subs_on_v2(v2_silent: Path, v2_wav: Path, v2_srt: Path, out_v2: Path) -> Path:
    esc_srt = str(v2_srt).replace("\\", "/").replace(":", "\\:")
    style = (
        "FontName=Segoe UI,FontSize=12,Bold=0,"
        "PrimaryColour=&H00F8FAFC,OutlineColour=&H80050B16,BackColour=&HB0050B16,"
        "BorderStyle=4,Outline=1,Shadow=0,MarginV=12,Alignment=2"
    )
    vf = f"subtitles='{esc_srt}':force_style='{style}',format=yuv420p"
    subprocess.run(
        [
            FFMPEG, "-y", "-loglevel", "error",
            "-i", str(v2_silent), "-i", str(v2_wav),
            "-vf", vf,
            *ENC_VIDEO, *ENC_AUDIO, "-shortest", str(out_v2),
        ],
        check=True,
    )
    return out_v2


def concat_and_loudnorm(orig_trim: Path, v2_part: Path, out_mp4: Path) -> None:
    joined = BLOCKS_DIR / "joined_raw.mp4"
    fc = (
        "[0:v]scale=1920:1080:out_color_matrix=bt709:out_range=tv,fps=30,format=yuv420p,setsar=1[v0];"
        "[1:v]scale=1920:1080:out_color_matrix=bt709:out_range=tv,fps=30,format=yuv420p,setsar=1[v1];"
        "[0:a]aresample=48000,aformat=channel_layouts=stereo[a0];"
        "[1:a]aresample=48000,aformat=channel_layouts=stereo[a1];"
        "[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]"
    )
    subprocess.run(
        [
            FFMPEG, "-y", "-loglevel", "error",
            "-i", str(orig_trim), "-i", str(v2_part),
            "-filter_complex", fc,
            "-map", "[v]", "-map", "[a]",
            *ENC_VIDEO, *ENC_AUDIO, str(joined),
        ],
        check=True,
    )
    # 2-pass loudnorm (-16 LUFS, TP -1.5 dBTP)
    p1 = subprocess.run(
        [
            FFMPEG, "-hide_banner", "-i", str(joined),
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True, text=True, check=True,
    )
    m = re.search(r"\{[\s\S]*\}", p1.stderr)
    if not m:
        raise RuntimeError("Não consegui ler estatísticas do loudnorm passo 1")
    st = json.loads(m.group(0))
    ln = (
        f"loudnorm=I=-16:TP=-1.5:LRA=11:"
        f"measured_I={st['input_i']}:measured_TP={st['input_tp']}:"
        f"measured_LRA={st['input_lra']}:measured_thresh={st['input_thresh']}:"
        f"offset={st['target_offset']}:linear=true"
    )
    subprocess.run(
        [
            FFMPEG, "-y", "-loglevel", "error",
            "-i", str(joined),
            "-c:v", "copy",
            "-af", ln, *ENC_AUDIO,
            "-movflags", "+faststart",
            str(out_mp4),
        ],
        check=True,
    )


def main() -> None:
    BLOCKS_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    scenes, cues, audio_events, total_v2 = build_v2_timeline()
    print(f"[TIMELINE V2] {len(scenes)} cenas · {len(cues)} legendas · {total_v2:.2f}s", flush=True)

    v2_silent = BLOCKS_DIR / "v2_silent.mp4"
    v2_wav = BLOCKS_DIR / "v2_mix.wav"
    v2_srt = BLOCKS_DIR / "v2_only.srt"
    v2_burned = BLOCKS_DIR / "v2_burned.mp4"
    orig_trim = BLOCKS_DIR / "orig_trim.mp4"

    render_v2_video_silent(scenes, total_v2, v2_silent)
    print("[AUDIO V2] Mixando voz + trilha com ducking ...", flush=True)
    mix_v2_audio(audio_events, total_v2, v2_wav)
    write_srt_v2_only(cues, v2_srt)
    print("[SUBS V2] Queimando legendas na parte V2 ...", flush=True)
    burn_subs_on_v2(v2_silent, v2_wav, v2_srt, v2_burned)

    print(f"[ORIG] Cortando original até {CUT_ORIG_S:.1f}s com fade-out ...", flush=True)
    subprocess.run(
        [
            FFMPEG, "-y", "-loglevel", "error",
            "-i", str(ORIG_MP4), "-t", f"{CUT_ORIG_S:.3f}",
            "-vf", f"fade=t=out:st={CUT_ORIG_S - 0.45:.3f}:d=0.45,format=yuv420p",
            "-af", f"afade=t=out:st={CUT_ORIG_S - 0.45:.3f}:d=0.45",
            *ENC_VIDEO, *ENC_AUDIO, str(orig_trim),
        ],
        check=True,
    )

    print("[FINAL] Concatenando e normalizando loudness (-16 LUFS) ...", flush=True)
    concat_and_loudnorm(orig_trim, v2_burned, OUT_MP4)
    merge_srt(ORIG_SRT, cues, CUT_ORIG_S, OUT_SRT)

    # Auditoria rápida do SRT final
    srt_txt = OUT_SRT.read_text(encoding="utf-8").lower()
    bad = [t for t in TERMOS_PROIBIDOS if t in srt_txt]
    dur_final = probe_duration(OUT_MP4)
    print(f"[PRONTO] {OUT_MP4} ({dur_final:.2f}s) | termos proibidos no SRT: {bad}", flush=True)


if __name__ == "__main__":
    main()
