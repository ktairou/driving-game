# Makes the clips the game speaks with (src/voice.js), from the list that
# tools/voice-lines.mjs writes, with the Kokoro voice model (free, Apache 2.0)
# running on this PC. Nothing is sent anywhere.
#
#   node tools/voice-lines.mjs
#   tools/.cache/voice-env/Scripts/python -I tools/voice-make.py [voice] [--limit N]
#
# Needs, in tools/.cache (not uploaded): voice-model/kokoro-v1.0.onnx and
# voices-v1.0.bin (github.com/thewh1teagle/kokoro-onnx, release model-files-v1.0),
# voice-env (a Python environment with `pip install kokoro-onnx`), and ffmpeg.
# A clip already made for the same words is kept, so a second run only makes
# what is new. Writes public/assets/voice/<voice>.bin (every clip, one after
# another, as MP3) and <voice>.json ({ clip's name: [where it starts, how long] }).
import sys, os, json, time, wave, subprocess, site

sys.path.append(site.getusersitepackages())  # (onnxruntime and numpy are already on this PC, there)
import numpy as np
from kokoro_onnx import Kokoro

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", ".cache")
args = [a for a in sys.argv[1:] if not a.startswith("--")]
VOICE = args[0] if args else "bm_fable"
LIMIT = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else 10**9
WORK = os.path.join(CACHE, "voice", VOICE)
os.makedirs(WORK, exist_ok=True)
RATE = 24000
LOUD = 0.085  # how loud every clip is made (its average level), so none stands out


def tidy(a):
    """Cuts the quiet off both ends (leaving a breath), and sets the loudness."""
    a = np.asarray(a, dtype=np.float32).flatten()
    loud = np.flatnonzero(np.abs(a) > 0.012)
    if len(loud):
        a = a[max(0, loud[0] - int(0.012 * RATE)) : min(len(a), loud[-1] + int(0.05 * RATE))]
    rms = float(np.sqrt(np.mean(a * a))) or 1.0
    a = a * min(3.0, max(0.4, LOUD / rms))
    peak = float(np.max(np.abs(a))) or 1.0
    if peak > 0.97:
        a = a * (0.97 / peak)
    fade = int(0.006 * RATE)
    a[:fade] *= np.linspace(0, 1, fade)
    a[-fade:] *= np.linspace(1, 0, fade)
    return a


def main():
    clips = json.load(open(os.path.join(CACHE, "voice", "lines.json"), encoding="utf8"))["clips"]
    made_path = os.path.join(WORK, "made.json")
    made = json.load(open(made_path, encoding="utf8")) if os.path.exists(made_path) else {}
    todo = [k for k, words in clips.items() if made.get(k) != words or not os.path.exists(os.path.join(WORK, k + ".mp3"))]
    print(f"{len(clips)} clips, {len(todo)} to make", flush=True)
    k = None
    t0 = time.time()
    for n, key in enumerate(todo[:LIMIT]):
        if k is None:
            k = Kokoro(os.path.join(CACHE, "voice-model", "kokoro-v1.0.onnx"), os.path.join(CACHE, "voice-model", "voices-v1.0.bin"))
        words = clips[key]
        a, sr = k.create(words, voice=VOICE, speed=1.0, lang="en-gb")
        assert sr == RATE, sr
        a = tidy(a)
        wav = os.path.join(WORK, key + ".wav")
        with wave.open(wav, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes((np.clip(a, -1, 1) * 32767).astype("<i2").tobytes())
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-codec:a", "libmp3lame", "-b:a", "32k", "-ac", "1", "-ar", str(RATE), "-write_xing", "0", "-id3v2_version", "0", os.path.join(WORK, key + ".mp3")], check=True)
        os.remove(wav)
        made[key] = words
        if n % 50 == 49:
            json.dump(made, open(made_path, "w", encoding="utf8"))
            print(f"  {n + 1} made, {time.time() - t0:.0f} s", flush=True)
    json.dump(made, open(made_path, "w", encoding="utf8"))
    left = [k for k in clips if made.get(k) != clips[k]]
    if left:
        print(f"{len(left)} still to make: run again")
        return
    out = os.path.join(ROOT, "public", "assets", "voice")
    os.makedirs(out, exist_ok=True)
    index = {}
    at = 0
    name = VOICE.split("_")[-1]
    with open(os.path.join(out, name + ".bin"), "wb") as pack:
        for key in sorted(clips):
            data = open(os.path.join(WORK, key + ".mp3"), "rb").read()
            pack.write(data)
            index[key] = [at, len(data)]
            at += len(data)
    json.dump(index, open(os.path.join(out, name + ".json"), "w"), separators=(",", ":"))
    print(f"packed {len(index)} clips, {at / 1048576:.1f} MB")


main()
