"""Makes a demo film's soundtrack: a beat, its chords and its effects, all synthesised here (nothing sampled, so
nothing to license).

    python sound.py <film folder: cues.json> <out.wav>

The track follows the picture: while a key is held ("night" in cues.json) it is muffled, as if through a wall; when the
file is let go it opens up. Needs: pip install numpy scipy soundfile
"""
import json
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, sosfilt

RATE = 48000
film, out = sys.argv[1:3]
cues = json.load(open(f"{film}/cues.json"))
length = int(cues["duration"] * RATE)
beat = 60 / cues["bpm"]
rng = np.random.default_rng(4)
time = lambda seconds: np.arange(int(seconds * RATE)) / RATE
note = lambda n: 440 * 2 ** ((n - 69) / 12)
stereo = lambda: np.zeros((2, length))


def filtered(x, low=None, high=None, order=2):
    if low:
        x = sosfilt(butter(order, low, "highpass", fs=RATE, output="sos"), x)
    if high:
        x = sosfilt(butter(order, high, "lowpass", fs=RATE, output="sos"), x)
    return x


def put(track, sound, at, gain=1.0, pan=0.0):
    i = int(round(at * RATE))
    sound = np.atleast_2d(sound)
    if len(sound) == 1:
        sound = np.vstack([sound * np.sqrt((1 - pan) / 2), sound * np.sqrt((1 + pan) / 2)]) * 1.414
    n = min(sound.shape[1], length - i)
    if n > 0:
        track[:, i : i + n] += sound[:, :n] * gain


def ramp(points):
    """A curve through [second, value] pairs, for every sample"""
    x, y = zip(*points)
    return np.interp(np.arange(length) / RATE, x, y)


# ---- Drums
def kick():
    t = time(0.34)
    return np.tanh(2.2 * np.sin(2 * np.pi * (47 * t + 6.2 * (1 - np.exp(-t * 30)))) * np.exp(-t * 9.5)) + filtered(rng.normal(size=len(t)), low=2500) * np.exp(-t * 260) * 0.5


def clap():
    t = time(0.26)
    shape = sum(np.where(t > d, np.exp(-(t - d) * k), 0) for d, k in ((0, 190), (0.011, 190), (0.023, 26)))
    return filtered(rng.normal(size=len(t)), low=1100, high=7000) * shape * 0.6


def hat(open_=False):
    t = time(0.2 if open_ else 0.05)
    return filtered(rng.normal(size=len(t)), low=7800) * np.exp(-t * (17 if open_ else 95))


# ---- Notes
def saw(f, t, parts=14):
    return sum(np.sin(2 * np.pi * f * k * t + k) / k for k in range(1, parts) if f * k < 15000)


def bass(n, seconds):
    t = time(seconds)
    f = note(n)
    tone = np.sin(2 * np.pi * f * t) + 0.55 * filtered(saw(f, t, 9), high=700)
    return np.tanh(tone * 1.3) * np.minimum(1, t / 0.004) * np.minimum(1, (seconds - t) / 0.02) * np.exp(-t * 2.2)


def stab(notes, seconds=0.5):
    """A short bright chord, wide"""
    t = time(seconds)
    sides = [sum(saw(note(n + d), t, 10) for n in notes for d in ds) for ds in ((-0.09, 0.03), (0.08, -0.04))]
    dark = np.stack([filtered(s, low=180, high=1500) for s in sides])
    bright = np.stack([filtered(s, low=180, high=6500) for s in sides])
    return (dark + 1.5 * bright * np.exp(-t * 8)) * np.exp(-t * 5) * np.minimum(1, t / 0.003) / len(notes)


def pluck(n, seconds=0.5):
    t = time(seconds)
    f = note(n)
    return np.sin(2 * np.pi * f * t + 1.6 * np.exp(-t * 22) * np.sin(4 * np.pi * f * t)) * np.exp(-t * 9) * np.minimum(1, t / 0.002)


def pad(notes, seconds):
    t = time(seconds)
    sides = [sum(saw(note(n + d), t, 7) for n in notes) for d in (-0.07, 0.06)]
    return np.stack([filtered(s, low=140, high=1900) for s in sides]) * np.minimum(1, t / 0.12) * np.minimum(1, (seconds - t) / 0.12) / len(notes)


drums, tops, music = stereo(), stereo(), stereo()
pump = np.ones(length)
beats = int(cues["duration"] / beat)
inside = lambda t, spans: any(a - 1e-6 <= t < b - 1e-6 for a, b in spans)
for i in range(beats * 4):
    at = i * beat / 4
    if i % 4 == 0 and inside(at, cues["kick"]):
        put(drums, kick(), at, 0.5)
        n, k = int(at * RATE), int(0.3 * RATE)
        end = min(length, n + k)
        pump[n:end] = np.minimum(pump[n:end], 0.25 + 0.75 * (np.arange(k)[: end - n] / k) ** 0.8)
    if i % 8 == 4 and inside(at, cues["clap"]):
        put(tops, clap(), at, 0.5)
    if inside(at, cues["hats"]):
        put(tops, hat(i % 4 == 2), at, 0.26 if i % 4 == 2 else 0.12, 0.25 if i % 2 else -0.15)
for a, b in cues["rolls"]:
    n = int(round((b - a) / (beat / 4)))
    for i in range(n):
        put(tops, clap(), a + i * beat / 4, 0.06 + 0.24 * (i / n) ** 1.6)
for at, seconds, root, notes in cues["chords"]:
    put(music, pad(notes, seconds), at, 0.10)
    for i in range(int(round(seconds / (beat / 4)))):
        t = at + i * beat / 4
        if inside(t, cues["bass"]) and i % 2 == 0:
            put(music, bass(root + (12 if i % 8 == 6 else 0), beat / 2 * 0.92), t, 0.2)
        if inside(t, cues["stabs"]) and i % 8 in (0, 3, 6):
            put(music, stab(notes), t, 0.27)
        if inside(t, cues["plucks"]):
            put(music, pluck(notes[(i * 3) % len(notes)] + (24 if i % 5 == 0 else 12)), t, 0.11, 0.6 * np.sin(i * 1.7))
for at, n in cues["tune"]:
    put(music, pluck(n, 0.9) + 0.5 * pluck(n + 12, 0.9), at, 0.24)
music *= pump


# ---- Effects
def whoosh(seconds, up=True):
    t = time(seconds)
    k = t / seconds
    noise = rng.normal(size=len(t))
    bands = [filtered(noise, low=f, high=f * 1.9) for f in (260, 600, 1300, 2600, 5200)]
    centre = (k if up else 1 - k) * 4
    return sum(band * np.exp(-((centre - i) ** 2) * 1.4) for i, band in enumerate(bands)) * np.sin(np.pi * k) ** 1.4 * 0.5


def riser(seconds):
    t = time(seconds)
    k = t / seconds
    noise = rng.normal(size=len(t))
    air = sum(filtered(noise, low=f, high=f * 2) * np.exp(-((k * 4 - i) ** 2)) for i, f in enumerate((400, 900, 1900, 3800, 7600)))
    tone = np.sin(2 * np.pi * np.cumsum(180 * 2 ** (k * 2.2)) / RATE) * 0.3
    return (air * 0.6 + tone) * k**2 * np.minimum(1, (seconds - t) / 0.01)


def key():
    """A big key, struck"""
    t = time(0.8)
    down = filtered(rng.normal(size=len(t)), low=900, high=6000) * np.exp(-t * 85) * 0.9
    body = np.sin(2 * np.pi * (88 * t + 3 * (1 - np.exp(-t * 40)))) * np.exp(-t * 16)
    boom = np.sin(2 * np.pi * (36 * t + 7 * (1 - np.exp(-t * 9)))) * np.exp(-t * 4.2) * 1.1
    return np.tanh(down + body + boom)


def boom():
    t = time(1.3)
    return np.tanh(1.8 * np.sin(2 * np.pi * (33 * t + 9 * (1 - np.exp(-t * 11)))) * np.exp(-t * 3.4) + filtered(rng.normal(size=len(t)), high=1200) * np.exp(-t * 28) * 0.7)


def crash():
    t = time(1.7)
    return filtered(rng.normal(size=len(t)), low=3800) * np.exp(-t * 3.2) * 0.5


def chime(root):
    parts = [(int(i * 0.045 * RATE), pluck(root + n, 1.3)) for i, n in enumerate((0, 4, 7, 12, 16))]
    sound = np.zeros(int(1.6 * RATE))
    for start, part in parts:
        sound[start : start + len(part)] += part
    return sound


def pop():
    t = time(0.14)
    return np.sin(2 * np.pi * (380 * t + 1500 * t * t)) * np.exp(-t * 24) * np.minimum(1, t / 0.002)


def tick(n):
    t = time(0.2)
    return np.sin(2 * np.pi * note(n) * t) * np.exp(-t * 30) + filtered(rng.normal(size=len(t)), low=4000) * np.exp(-t * 160) * 0.5


def zipper():
    t = time(0.34)
    teeth = np.clip(np.sin(2 * np.pi * (34 * t + 120 * t * t)) * 8, 0, 1)
    return filtered(rng.normal(size=len(t)), low=2200, high=9000) * teeth * (0.3 + 2 * t)


def squeeze(seconds):
    t = time(seconds)
    fall_ = np.sin(2 * np.pi * np.cumsum(520 * 2 ** (-2.6 * t / seconds)) / RATE)
    return (np.tanh(3 * fall_) * 0.35 + filtered(rng.normal(size=len(t)), low=200, high=1400) * 0.5) * np.minimum(1, t / 0.03) * np.minimum(1, (seconds - t) / 0.01)


MAKE = {
    "whoosh": (lambda x=0.4: whoosh(x), 0.34), "fall": (lambda x=0.4: whoosh(x, False), 0.3), "riser": (riser, 0.34), "key": (lambda: key(), 0.62), "boom": (lambda: boom(), 0.6),
    "crash": (lambda: crash(), 0.3), "chime": (lambda x=72: chime(x), 0.16), "pop": (lambda: pop(), 0.3), "tick": (tick, 0.26), "zipper": (lambda: zipper(), 0.45), "squeeze": (squeeze, 0.3),
}
effects = stereo()
for at, kind, *rest in cues["effects"]:
    make, gain = MAKE[kind]
    put(effects, make(*rest), at, gain)

# ---- Mix
t = time(1.3)
room = np.stack([filtered(rng.normal(size=len(t)), low=350, high=7000) * np.exp(-t * 5) for _ in range(2)])
room /= np.sqrt(np.sum(room**2, axis=1, keepdims=True))
wet = lambda x, amount: x + amount * np.stack([fftconvolve(x[i], room[i])[:length] for i in range(2)])
night = ramp(cues["night"])
band = wet(music, 0.3) * 1.15 + wet(tops, 0.12)
muffled = np.stack([filtered(x, high=520, order=4) for x in band]) * 1.15
band = band * np.sqrt(1 - night) + muffled * np.sqrt(night)
mix = (band + drums * (1 - 0.25 * night)) * ramp(cues["level"]) + wet(effects, 0.2)
# Glue, then a soft ceiling
mix = np.tanh(mix * 1.15) * 0.86
edge = int(0.02 * RATE)
mix[:, -edge:] *= np.linspace(1, 0, edge)
sf.write(out, mix.T, RATE, subtype="PCM_24")
for a in range(0, int(cues["duration"]), 2):
    part = mix[:, a * RATE : (a + 2) * RATE]
    print(f"{a:2d} s  {20 * np.log10(np.sqrt(np.mean(part**2)) + 1e-9):6.1f} dB  {'#' * int(max(0, 40 + 20 * np.log10(np.sqrt(np.mean(part**2)) + 1e-9)))}")
