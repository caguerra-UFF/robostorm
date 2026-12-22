# -*- coding: utf-8 -*-
"""Renderizador completo do Curso RoboStorm (6 módulos, ~6 min, 1920x1080 @ 30fps, -16 LUFS)."""
from __future__ import annotations

import argparse
import asyncio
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

from common import CHROME_ARGS, FFMPEG, H, W  # noqa: E402
from music import SR, make_music  # noqa: E402
from pronuncia_curso_robostorm import (  # noqa: E402
    BLOCKS_DEF,
    FINAL_ORDER,
    TERMOS_PROIBIDOS,
    limpar_texto_legenda,
)
from tts_curso_robostorm import TTS_DIR, WORK_CURSO, probe_duration, run_all_tts  # noqa: E402

TAKES_DIR = WORK_CURSO / "takes"
BLOCKS_DIR = WORK_CURSO / "blocks"
TIMELINES_DIR = WORK_CURSO / "timelines"

OUT_DIR = ROOT / "output" / "videos" / "robostorm_curso_completo"
OUT_MP4 = OUT_DIR / "RoboStorm_Curso_Completo.mp4"
OUT_SRT = OUT_DIR / "RoboStorm_Curso_Completo.srt"

SCENES_HTML = SUITE_DIR / "cenas_curso_robostorm.html"
SCENES_HTML_URI = SCENES_HTML.as_uri()

FPS = 30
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

BLOCK_CFG = {
    "m1_historia": {"has_title": True, "title_fade_start": 2.75, "pre_pad": 3.20},
    "m2_codigo_hardware": {"has_title": False, "pre_pad": 0.40},
    "m3_teoria_metodo": {"has_title": False, "pre_pad": 0.40},
    "m4_exemplos_treino": {"has_title": False, "pre_pad": 0.45},
    "m5_estatisticas": {"has_title": False, "pre_pad": 0.40},
    "m6_referencias_fim": {"has_title": False, "pre_pad": 0.40},
}


def ensure_dirs() -> None:
    for d in (TTS_DIR, TAKES_DIR, BLOCKS_DIR, TIMELINES_DIR, OUT_DIR):
        d.mkdir(parents=True, exist_ok=True)


def _sec_to_srt(sec: float) -> str:
    ms = int(round(max(0.0, sec) * 1000))
    h = ms // 3_600_000
    ms %= 3_600_000
    m = ms // 60_000
    ms %= 60_000
    s = ms // 1000
    ms %= 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def _balance_two_lines(chunk: str, max_line: int = 40) -> list[str]:
    chunk = chunk.strip()
    if len(chunk) <= max_line:
        return [chunk]
    words = chunk.split()
    best = None
    for i in range(1, len(words)):
        l1 = " ".join(words[:i])
        l2 = " ".join(words[i:])
        if len(l1) <= max_line and len(l2) <= max_line:
            pen = abs(len(l1) - len(l2))
            if words[i - 1][-1] in ",.;:?!":
                pen -= 12
            if best is None or pen < best[0]:
                best = (pen, l1, l2)
    if best:
        return [best[1], best[2]]
    best_split = min(range(1, len(words)), key=lambda i: max(len(" ".join(words[:i])), len(" ".join(words[i:]))))
    return [" ".join(words[:best_split]), " ".join(words[best_split:])]


def split_caption_cues(text: str, start: float, dur: float, max_chars: int = 70) -> list[dict]:
    words = text.split()
    total_len = len(text)
    if total_len <= max_chars or len(words) < 4:
        return [{"a": start, "b": start + dur, "lines": _balance_two_lines(text)}]

    n_chunks = max(2, int(np.ceil(total_len / max_chars)))
    n = len(words)
    if n < n_chunks:
        return [{"a": start, "b": start + dur, "lines": _balance_two_lines(text)}]

    def seg_len(i: int, j: int) -> int:
        return sum(len(words[k]) for k in range(i, j)) + (j - i - 1)

    target = total_len / n_chunks
    INF = 1e12
    dp = [[INF] * (n + 1) for _ in range(n_chunks + 1)]
    prev = [[-1] * (n + 1) for _ in range(n_chunks + 1)]
    dp[0][0] = 0.0
    for k in range(1, n_chunks + 1):
        for j in range(k, n + 1):
            for i in range(k - 1, j):
                if dp[k - 1][i] >= INF:
                    continue
                L = seg_len(i, j)
                if L > max_chars + 8 and j > i + 1:
                    continue
                cost = (L - target) ** 2
                if L < 18:
                    cost += (18 - L) * 60
                if j < n and words[j - 1][-1] in ".?!;:":
                    cost -= 650
                cand = dp[k - 1][i] + cost
                if cand < dp[k][j]:
                    dp[k][j] = cand
                    prev[k][j] = i

    if prev[n_chunks][n] == -1:
        return split_caption_cues(text, start, dur, max_chars=max_chars + 12)

    chunks = []
    cur_j = n
    for k in range(n_chunks, 0, -1):
        cur_i = prev[k][cur_j]
        chunks.append(" ".join(words[cur_i:cur_j]))
        cur_j = cur_i
    chunks.reverse()

    total_chars = sum(max(1, len(c)) for c in chunks)
    cues = []
    t = start
    for ch in chunks:
        cdur = dur * (max(1, len(ch)) / total_chars)
        cues.append({"a": t, "b": t + cdur, "lines": _balance_two_lines(ch, max_line=40)})
        t += cdur
    return cues


def build_block_timeline(block_id: str, durs: dict[str, float]) -> tuple[dict, list[dict]]:
    cfg = BLOCK_CFG[block_id]
    beats_src = BLOCKS_DEF[block_id]
    t = float(cfg["pre_pad"])
    tl_beats = []
    cues = []

    for idx, b in enumerate(beats_src):
        clean_txt = limpar_texto_legenda(b["text"])
        d = float(durs[b["id"]])
        pad = float(b.get("pause", 1.0))
        b_cues = split_caption_cues(clean_txt, t, d)
        cues.extend(b_cues)
        span_start = 0.0 if idx == 0 else t
        span_end = t + d + pad
        tl_beats.append({
            "id": b["id"],
            "source": b["source"],
            "scene": b["scene"],
            "text": clean_txt,
            "start": round(t, 3),
            "slot": round(d, 3),
            "pad": round(pad, 3),
            "span_start": round(span_start, 3),
            "span_end": round(span_end, 3),
            "chunks": [{"t0": round(c["a"], 3), "t1": round(c["b"], 3), "txt": "\n".join(c["lines"])} for c in b_cues],
        })
        t = span_end

    tl = {
        "block_id": block_id,
        "has_title": bool(cfg.get("has_title", False)),
        "title_fade_start": float(cfg.get("title_fade_start", 2.75)),
        "total": round(t, 3),
        "beats": tl_beats,
    }
    (TIMELINES_DIR / f"{block_id}.json").write_text(json.dumps(tl, ensure_ascii=False, indent=2), encoding="utf-8")
    return tl, cues


def render_html_span(tl: dict, t0: float, t1: float, out_mp4: Path, fade_in: float = 0.30, fade_out: float = 0.30) -> Path:
    from playwright.sync_api import sync_playwright

    dur_s = max(0.5, t1 - t0)
    raw_mp4 = out_mp4.with_name(out_mp4.stem + "_raw.mp4")
    n_frames = max(2, int(round(dur_s * FPS)))
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel="chrome", headless=True, args=CHROME_ARGS)
        pg = br.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
        pg.goto(SCENES_HTML_URI, wait_until="load")
        pg.wait_for_function("window.__ready === true")
        pg.evaluate("document.fonts.ready")
        pg.evaluate("tl => window.setTimeline(tl)", tl)

        ff = subprocess.Popen(
            [
                FFMPEG, "-v", "error", "-y",
                "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-",
                "-vf", "scale=1920:1080:out_color_matrix=bt709:out_range=tv,format=yuv420p",
                *ENC_VIDEO, str(raw_mp4),
            ],
            stdin=subprocess.PIPE,
        )
        for k in range(n_frames):
            pg.evaluate("t => window.render(t)", t0 + k / FPS)
            ff.stdin.write(pg.screenshot(type="jpeg", quality=93))
        ff.stdin.close()
        if ff.wait() != 0:
            raise RuntimeError(f"ffmpeg falhou ao renderizar HTML {out_mp4.name}")
        br.close()

    vf = ["setpts=PTS-STARTPTS", f"fps={FPS}", "scale=1920:1080:out_color_matrix=bt709:out_range=tv"]
    if fade_in > 0.01:
        vf.append(f"fade=t=in:st=0:d={fade_in:.2f}")
    if fade_out > 0.01:
        vf.append(f"fade=t=out:st={max(0.0, dur_s - fade_out):.3f}:d={fade_out:.2f}")
    vf.append("format=yuv420p")
    subprocess.run(
        [FFMPEG, "-y", "-loglevel", "error", "-i", str(raw_mp4), "-vf", ",".join(vf), *ENC_VIDEO, "-t", f"{dur_s:.3f}", str(out_mp4)],
        check=True,
    )
    raw_mp4.unlink(missing_ok=True)
    return out_mp4


TRIM_TAKES = {
    "c_codigo_setup": 2.0,
    "c_codigo_tabs": 2.0,
    "c_raiox_hw": 2.0,
    "c_lab_modo": 1.6,
    "c_infinita_paisagem": 2.0,
    "c_infinita_fim": 2.0,
    "c_ml_ajustes": 2.0,
    "c_ex1_base": 2.2,
    "c_ex1_enxame": 2.4,
    "c_ex2_lab_par": 2.4,
    "c_ex2_lab_log": 4.4,
    "c_ex3_duelo": 4.8,
}


def render_real_take(take_name: str, target_dur: float, out_mp4: Path, fade_in: float = 0.25, fade_out: float = 0.25) -> Path:
    src = TAKES_DIR / f"{take_name}.webm"
    if not src.exists():
        raise FileNotFoundError(f"Take ausente: {src}")
    full_dur = max(0.5, probe_duration(src))
    trim_s = min(max(0.0, full_dur - 2.5), float(TRIM_TAKES.get(take_name, 0.0)))
    src_dur = max(0.5, full_dur - trim_s)
    ratio = target_dur / src_dur
    pts_scale = min(1.42, max(0.72, ratio))
    scaled_dur = src_dur * pts_scale
    pad_tail = max(0.0, target_dur - scaled_dur + 0.05)

    vf = [
        f"setpts={pts_scale:.4f}*PTS",
        "scale=1920:1080:force_original_aspect_ratio=decrease",
        "pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#050b16",
        f"fps={FPS}",
    ]
    if pad_tail > 0.01:
        vf.append(f"tpad=stop_mode=clone:stop_duration={pad_tail:.3f}")
    if fade_in > 0.01:
        vf.append(f"fade=t=in:st=0:d={fade_in:.2f}")
    if fade_out > 0.01:
        vf.append(f"fade=t=out:st={max(0.0, target_dur - fade_out):.3f}:d={fade_out:.2f}")
    vf.extend(["scale=1920:1080:out_color_matrix=bt709:out_range=tv", "format=yuv420p", "setsar=1"])

    cmd = [FFMPEG, "-y", "-loglevel", "error"]
    if trim_s > 0.05:
        cmd += ["-ss", f"{trim_s:.2f}"]
    cmd += ["-i", str(src), "-an", "-vf", ",".join(vf), "-t", f"{target_dur:.3f}", *ENC_VIDEO, str(out_mp4)]
    subprocess.run(cmd, check=True)
    return out_mp4


def concat_video_parts(parts: list[Path], out_mp4: Path) -> Path:
    if len(parts) == 1:
        if parts[0] != out_mp4:
            subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", str(parts[0]), "-c", "copy", str(out_mp4)], check=True)
        return out_mp4
    fc = []
    for i in range(len(parts)):
        fc.append(f"[{i}:v]scale=1920:1080:out_color_matrix=bt709:out_range=tv,fps={FPS},format=yuv420p,setsar=1[v{i}]")
    cin = "".join(f"[v{i}]" for i in range(len(parts)))
    fc.append(f"{cin}concat=n={len(parts)}:v=1:a=0[vout]")
    cmd = [FFMPEG, "-y", "-loglevel", "error"]
    for p in parts:
        cmd += ["-i", str(p)]
    cmd += ["-filter_complex", ";".join(fc), "-map", "[vout]", *ENC_VIDEO, str(out_mp4)]
    subprocess.run(cmd, check=True)
    return out_mp4


def render_block_video(block_id: str, tl: dict, force: bool = False) -> Path:
    out_mp4 = BLOCKS_DIR / f"{block_id}_v.mp4"
    total_dur = float(tl["total"])
    if not force and out_mp4.exists() and out_mp4.stat().st_size > 200_000:
        if abs(probe_duration(out_mp4) - total_dur) < 0.30:
            print(f"[REUSE-V] {block_id}: {total_dur:.2f}s", flush=True)
            return out_mp4

    # Agrupa trechos contíguos de HTML (render contínuo no mesmo timeline) vs takes reais individuais
    beats = tl["beats"]
    runs: list[dict] = []
    for b in beats:
        if b["source"] == "html" and runs and runs[-1]["source"] == "html":
            runs[-1]["t1"] = b["span_end"]
            runs[-1]["label"] += "_" + b["id"]
        else:
            runs.append({
                "source": b["source"],
                "scene": b["scene"],
                "t0": b["span_start"],
                "t1": b["span_end"],
                "label": b["id"],
            })

    sub_parts: list[Path] = []
    for idx, r in enumerate(runs):
        sub_p = BLOCKS_DIR / f"{block_id}_run_{idx}_{r['label']}.mp4"
        fi = 0.0 if (idx == 0 and tl["has_title"]) else 0.25
        fo = 0.65 if (block_id == "m6_referencias_fim" and idx == len(runs) - 1) else 0.25
        if r["source"] == "html":
            render_html_span(tl, r["t0"], r["t1"], sub_p, fade_in=fi, fade_out=fo)
        else:
            render_real_take(r["scene"], r["t1"] - r["t0"], sub_p, fade_in=fi, fade_out=fo)
        sub_parts.append(sub_p)

    concat_video_parts(sub_parts, out_mp4)
    print(f"[VIDEO-CURSO] {block_id:20s}: {probe_duration(out_mp4):.2f}s ({len(runs)} segmento(s))", flush=True)
    return out_mp4


def measure_loudnorm(media_path: Path) -> dict:
    proc = subprocess.run(
        [FFMPEG, "-i", str(media_path), "-af", "loudnorm=I=-16.0:TP=-2.2:LRA=11:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    )
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", proc.stderr, re.DOTALL)
    if not m:
        raise RuntimeError(f"Falha loudnorm em {media_path}")
    return json.loads(m.group(0))


def write_unified_srt(cues: list[dict], out_path: Path) -> None:
    norm = [{"a": float(c["a"]), "b": float(c["b"]), "lines": list(c["lines"])} for c in cues]
    for i in range(1, len(norm)):
        if norm[i]["a"] < norm[i - 1]["b"]:
            norm[i - 1]["b"] = max(norm[i - 1]["a"] + 0.05, norm[i]["a"])
    lines = []
    for idx, c in enumerate(norm, start=1):
        lines.append(str(idx))
        lines.append(f"{_sec_to_srt(c['a'])} --> {_sec_to_srt(c['b'])}")
        lines.extend(c["lines"])
        lines.append("")
    out_path.write_text("\n".join(lines), encoding="utf-8")


def audit_srt(srt_path: Path) -> dict:
    raw = srt_path.read_text(encoding="utf-8")
    low = raw.lower()
    blocks = re.split(r"\r?\n\r?\n+", raw.strip())
    cues = []
    for blk in blocks:
        ls = [l.strip() for l in blk.splitlines() if l.strip()]
        if len(ls) >= 3 and "-->" in ls[1]:
            m = re.match(r"(\d+):(\d+):(\d+),(\d+)\s*-->\s*(\d+):(\d+):(\d+),(\d+)", ls[1])
            if m:
                a = int(m[1]) * 3600 + int(m[2]) * 60 + int(m[3]) + int(m[4]) / 1000
                b = int(m[5]) * 3600 + int(m[6]) * 60 + int(m[7]) + int(m[8]) / 1000
                cues.append({"a": a, "b": b, "lines": ls[2:]})
    overlaps = sum(1 for i in range(1, len(cues)) if cues[i]["a"] < cues[i - 1]["b"] - 0.001)
    non_mono = sum(1 for i in range(1, len(cues)) if cues[i]["a"] < cues[i - 1]["a"])
    max_line_len = max((len(ln) for c in cues for ln in c["lines"]), default=0)
    forbidden = {t: low.count(t) for t in TERMOS_PROIBIDOS}
    return {
        "total_cues": len(cues),
        "non_monotonic": non_mono,
        "overlaps": overlaps,
        "max_line_len": max_line_len,
        "forbidden": forbidden,
    }


def main(force: bool = False) -> None:
    ensure_dirs()
    dp = WORK_CURSO / "durations.json"
    durs = json.loads(dp.read_text(encoding="utf-8")) if (dp.exists() and not force) else asyncio.run(run_all_tts())

    v_parts: list[Path] = []
    all_cues: list[dict] = []
    beat_events: list[dict] = []
    seg_meta: list[dict] = []

    offset = 0.0
    for bid in FINAL_ORDER:
        tl, cues = build_block_timeline(bid, durs)
        vp = render_block_video(bid, tl, force=force)
        v_dur = probe_duration(vp)
        v_parts.append(vp)
        for b in tl["beats"]:
            beat_events.append({"id": b["id"], "start": offset + b["start"], "slot": b["slot"]})
        for c in cues:
            all_cues.append({"a": offset + c["a"], "b": offset + c["b"], "lines": c["lines"]})
        seg_meta.append({"id": bid, "start_s": round(offset, 3), "dur_s": round(v_dur, 3), "cues": len(cues)})
        offset += v_dur

    full_video_silent = BLOCKS_DIR / "_full_curso_silent.mp4"
    concat_video_parts(v_parts, full_video_silent)
    total_v_dur = probe_duration(full_video_silent)

    n = int(round(total_v_dur * SR))
    music = make_music(total_v_dur + 1.0)[:n].astype(np.float32)
    duck = np.ones(n, dtype=np.float32)
    voice = np.zeros((n, 2), dtype=np.float32)

    for ev in beat_events:
        _, data = wavfile.read(str(TTS_DIR / f"{ev['id']}.wav"))
        arr = data.astype(np.float32) / 32768.0
        if arr.ndim == 1:
            arr = np.stack([arr, arr], axis=1)
        s0 = max(0, int(round(ev["start"] * SR)))
        s1 = min(n, s0 + len(arr))
        if s1 > s0:
            voice[s0:s1] += arr[: s1 - s0]
            d0 = max(0, s0 - int(0.18 * SR))
            d1 = min(n, s1 + int(0.14 * SR))
            duck[d0:d1] = 0.28

    duck = uniform_filter1d(duck, size=max(1, int(0.22 * SR)))
    mix = np.clip(voice + (music * 0.32 * duck[:, None]), -1.0, 1.0)
    mix_wav = BLOCKS_DIR / "_full_curso_mix.wav"
    with wave.open(str(mix_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes((mix * 32767.0).astype(np.int16).tobytes())

    stats = measure_loudnorm(mix_wav)
    af = (
        f"loudnorm=I=-16.0:TP=-2.2:LRA=11:"
        f"measured_I={stats['input_i']}:measured_TP={stats['input_tp']}:"
        f"measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:"
        f"offset={stats['target_offset']}:linear=true:print_format=none,"
        f"afade=t=in:st=0:d=0.45,afade=t=out:st={max(0.0, total_v_dur - 1.10):.3f}:d=1.10"
    )
    subprocess.run(
        [
            FFMPEG, "-y", "-loglevel", "error",
            "-i", str(full_video_silent), "-i", str(mix_wav),
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "copy", *ENC_AUDIO, "-af", af,
            "-shortest", "-movflags", "+faststart",
            str(OUT_MP4),
        ],
        check=True,
    )

    write_unified_srt(all_cues, OUT_SRT)
    checks = audit_srt(OUT_SRT)
    ln_final = measure_loudnorm(OUT_MP4)
    total_final = probe_duration(OUT_MP4)

    summary = {
        "output_mp4": str(OUT_MP4),
        "output_srt": str(OUT_SRT),
        "total_duration_s": round(total_final, 3),
        "total_duration_fmt": f"{int(total_final // 60)}m {total_final % 60:04.1f}s",
        "loudness_lufs": float(ln_final["input_i"]),
        "true_peak_dbtp": float(ln_final["input_tp"]),
        "srt_audit": checks,
        "segments": seg_meta,
    }
    (WORK_CURSO / "manifesto_curso.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print("\n=== CURSO COMPLETO ROBOSTORM CONCLUÍDO ===", flush=True)
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    main(force=args.force)
