"""Trilha original, sintetizada (sem material de terceiros): ambiente corporativo calmo, ~84 bpm.

Camadas: pad (dente-de-serra detunado + filtro), arpejo dedilhado, baixo suave e pulso leve;
seções alternam a densidade a cada 16 compassos. Reverb simples (combs + all-pass).
"""
import numpy as np

SR = 44100


def _lp(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    # filtro de um polo vetorizado em blocos via lfilter manual
    try:
        from scipy.signal import lfilter
        return lfilter([1 - a], [1, -a], x)
    except Exception:
        for i, v in enumerate(x):
            acc = (1 - a) * v + a * acc
            y[i] = acc
        return y


def _note(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def _reverb(x, mix=0.28):
    from scipy.signal import lfilter
    out = np.zeros_like(x)
    for d, g in ((1557, 0.80), (1617, 0.79), (1491, 0.78), (1422, 0.77), (1277, 0.76), (1356, 0.75)):
        b = np.zeros(1); a = np.zeros(d + 1); a[0] = 1; a[d] = -g
        out += lfilter([1.0], a, x)
    out /= 6
    for d, g in ((225, 0.5), (556, 0.5)):
        b = np.zeros(d + 1); b[0] = -g; b[d] = 1
        a = np.zeros(d + 1); a[0] = 1; a[d] = -g
        out = lfilter(b, a, out)
    return (1 - mix) * x + mix * out


def make_music(seconds: float, seed: int = 7) -> np.ndarray:
    rng = np.random.default_rng(seed)
    bpm = 84
    beat = 60 / bpm
    bar = 4 * beat
    n = int(seconds * SR)
    t = np.arange(n) / SR
    L = np.zeros(n); R = np.zeros(n)
    # progressão (graus em lá menor/dó maior): Am9 – Fmaj7 – C(add9) – G6
    chords = [[57, 60, 64, 67, 71], [53, 57, 60, 64, 69], [48, 55, 60, 62, 64], [55, 59, 62, 64, 67]]
    basses = [45, 41, 48, 43]
    nbars = int(np.ceil(seconds / bar)) + 1
    # ---- pad
    pad = np.zeros(n)
    for b in range(nbars):
        ch = chords[b % 4]
        s0 = int(b * bar * SR); s1 = min(n, int((b + 1) * bar * SR) + int(0.6 * SR))
        if s0 >= n:
            break
        tt = np.arange(s1 - s0) / SR
        seg = np.zeros(s1 - s0)
        for m in ch[:4]:
            f = _note(m)
            for det in (-0.12, 0.12):
                ph = 2 * np.pi * f * (1 + det / 100) * tt + rng.uniform(0, 6.28)
                seg += 0.5 * (np.sin(ph) + 0.35 * np.sin(2 * ph) + 0.15 * np.sin(3 * ph))
        env = np.minimum(1, tt / 1.2) * np.minimum(1, np.maximum(0, (s1 - s0) / SR - tt) / 0.6)
        pad[s0:s1] += seg * env
    pad = _lp(pad, 900) * 0.045
    # ---- arpejo dedilhado (colcheias), presente em seções alternadas
    arp = np.zeros(n)
    eighth = beat / 2
    pattern = [0, 2, 1, 3, 2, 4, 3, 1]
    nsteps = int(seconds / eighth)
    for k in range(nsteps):
        b = int(k * eighth / bar)
        section = (b // 16) % 3
        if section == 0 and (k % 2):
            continue
        ch = chords[b % 4]
        m = ch[pattern[k % 8] % len(ch)] + 12
        f = _note(m)
        s0 = int(k * eighth * SR); dur = int(1.6 * SR)
        s1 = min(n, s0 + dur)
        if s0 >= n:
            break
        tt = np.arange(s1 - s0) / SR
        tone = np.sin(2 * np.pi * f * tt) + 0.25 * np.sin(4 * np.pi * f * tt) * np.exp(-tt * 6)
        vel = 0.75 + 0.25 * rng.random()
        arp[s0:s1] += tone * np.exp(-tt * 3.2) * np.minimum(1, tt / 0.004) * vel
    arp = _lp(arp, 3200) * 0.030
    # ---- baixo
    bass = np.zeros(n)
    for b in range(nbars):
        for half in (0, 2):
            s0 = int((b * bar + half * beat) * SR); s1 = min(n, s0 + int(2 * beat * SR))
            if s0 >= n:
                break
            tt = np.arange(s1 - s0) / SR
            f = _note(basses[b % 4] - 12)
            bass[s0:s1] += (np.sin(2 * np.pi * f * tt) + 0.2 * np.sin(4 * np.pi * f * tt)) * np.exp(-tt * 1.2) * np.minimum(1, tt / 0.01)
    bass = bass * 0.055
    # ---- pulso leve (só nas seções 1 e 2)
    pulse = np.zeros(n)
    for k in range(int(seconds / beat)):
        b = int(k * beat / bar)
        if (b // 16) % 3 == 0:
            continue
        s0 = int(k * beat * SR); s1 = min(n, s0 + int(0.25 * SR))
        if s0 >= n:
            break
        tt = np.arange(s1 - s0) / SR
        pulse[s0:s1] += np.sin(2 * np.pi * (60 + 50 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 14)
        hs0 = int((k * beat + beat / 2) * SR); hs1 = min(n, hs0 + int(0.05 * SR))
        if hs0 < n:
            pulse[hs0:hs1] += rng.normal(0, 1, hs1 - hs0) * np.exp(-np.arange(hs1 - hs0) / SR * 90) * 0.08
    pulse = pulse * 0.05
    mono = pad + bass + pulse
    L = mono + arp * 0.8
    R = mono + np.roll(arp, int(0.012 * SR)) * 0.8
    st = np.stack([L, R], axis=1)
    st[:, 0] = _reverb(st[:, 0]); st[:, 1] = _reverb(st[:, 1])
    # fades
    fi = int(0.5 * SR); fo = int(2.0 * SR)
    st[:fi] *= np.linspace(0, 1, fi)[:, None]
    st[-fo:] *= np.linspace(1, 0, fo)[:, None]
    st /= max(1e-9, np.abs(st).max()) / 0.5
    return st.astype(np.float32)


if __name__ == "__main__":
    import wave
    from common import SCRATCH
    m = make_music(40)
    with wave.open(str(SCRATCH / "music_test.wav"), "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((m * 32767).astype(np.int16).tobytes())
    print("ok")
