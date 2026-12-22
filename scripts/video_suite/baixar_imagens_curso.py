# -*- coding: utf-8 -*-
"""Baixa imagens livres (Wikimedia Commons API) para ilustrar história e teoria no curso RoboStorm.

Salva em H:\\SITEROBOSTORM\\video_sandbox\\work_robostorm_curso\\media\\ e gera media_manifest.json.
Se alguma busca falhar (offline/rate-limit), registra fallback seguro para as fotos locais da equipe.
"""
from __future__ import annotations

import json
import shutil
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MEDIA_DIR = ROOT / "video_sandbox" / "work_robostorm_curso" / "media"
UA = "RoboStormEducationalVideo/1.0 (https://github.com/robostorm; educational)"

QUERIES = [
    ("arduino_uno.jpg", "Arduino Uno R3 board", "Wikimedia Commons · Arduino Uno"),
    ("line_follower.jpg", "line follower robot", "Wikimedia Commons · Seguidor de Linha"),
    ("pid_control.jpg", "RoboCup mobile robot", "Wikimedia Commons · Competição RoboCup"),
]


def _api_get(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _download_file(url: str, dest: Path) -> bool:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = resp.read()
    if len(data) < 5000:
        return False
    dest.write_bytes(data)
    return True


def fetch_wikimedia_image(query: str, dest: Path) -> dict | None:
    q = urllib.parse.quote(query)
    search_url = (
        f"https://commons.wikimedia.org/w/api.php?action=query&list=search"
        f"&srsearch={q}&srnamespace=6&srlimit=6&format=json"
    )
    res = _api_get(search_url)
    hits = res.get("query", {}).get("search", [])
    for h in hits:
        title = h.get("title", "")
        if not title.lower().endswith((".jpg", ".jpeg", ".png")):
            continue
        t_enc = urllib.parse.quote(title)
        info_url = (
            f"https://commons.wikimedia.org/w/api.php?action=query&titles={t_enc}"
            f"&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1280&format=json"
        )
        info = _api_get(info_url)
        pages = info.get("query", {}).get("pages", {})
        for page in pages.values():
            ii = (page.get("imageinfo") or [{}])[0]
            img_url = ii.get("thumburl") or ii.get("url")
            if not img_url:
                continue
            try:
                if _download_file(img_url, dest):
                    meta = ii.get("extmetadata") or {}
                    lic = (meta.get("LicenseShortName") or {}).get("value", "Wikimedia Commons")
                    return {"file": dest.name, "title": title, "license": lic, "url": img_url}
            except Exception:
                continue
    return None


def main() -> None:
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, dict] = {}

    # Copia fotos reais locais da equipe
    for name in ("logo_robostorm.png", "futebol-robo-montado.jpg", "futebol-chassis.jpg", "premios-equipe.jpg"):
        src = ROOT / "assets" / "img" / name
        if src.exists():
            dst = MEDIA_DIR / name
            shutil.copy2(src, dst)
            manifest[name] = {"file": name, "credit": "Acervo Equipe RoboStorm", "ok": True}
            print(f"[MEDIA-LOCAL] {name}", flush=True)

    # Busca imagens abertas via Wikimedia Commons API
    for fname, query, label in QUERIES:
        dest = MEDIA_DIR / fname
        if dest.exists() and dest.stat().st_size > 10_000:
            manifest[fname] = {"file": fname, "credit": label, "ok": True}
            print(f"[MEDIA-CACHE] {fname}", flush=True)
            continue
        try:
            got = fetch_wikimedia_image(query, dest)
            if got:
                manifest[fname] = {**got, "credit": f"{label} ({got['license']})", "ok": True}
                print(f"[MEDIA-WEB] {fname} <- {got['title']} ({got['license']})", flush=True)
            else:
                manifest[fname] = {"file": "futebol-robo-montado.jpg", "credit": "Acervo Equipe RoboStorm (fallback)", "ok": False}
                print(f"[MEDIA-FALLBACK] {fname}", flush=True)
        except Exception as exc:
            manifest[fname] = {"file": "futebol-robo-montado.jpg", "credit": f"Acervo RoboStorm ({exc.__class__.__name__})", "ok": False}
            print(f"[MEDIA-ERR] {fname}: {exc}", flush=True)

    (MEDIA_DIR / "media_manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
