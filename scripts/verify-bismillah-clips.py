#!/usr/bin/env python3
"""Transcribes every public/audio/bismillah/<id>.mp3 with faster-whisper (Arabic) and checks that it says only
"بسم الله الرحمن الرحيم" (no "الحمد لله ..." from 1:2 after it). Prints one line per clip; exit 1 on any mismatch.

  ~/.local/share/cma-video/.venv/bin/python scripts/verify-bismillah-clips.py [--model small] [--dir public/audio/bismillah]

(faster-whisper lives in the cma-video venv on the dev machine; any Python with `faster_whisper` works.)
"""
import argparse
import json
import re
import sys
from pathlib import Path

from faster_whisper import WhisperModel

EXPECTED = "بسم الله الرحمن الرحيم"
HARAKAT = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭـ]")  # tashkeel, small marks, tatweel


def norm(text: str) -> str:
    text = HARAKAT.sub("", text)
    text = re.sub("[آأإٱ]", "ا", text)  # alef variants
    text = text.replace("ى", "ي")  # alef maqsura -> ya
    text = re.sub(r"[^ء-ي ]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def verdict(raw: str) -> str:
    """'ok' = exactly the Bismillah; 'near' = four words, the last three exact and the first one letter off (whisper-small
    hears a long melodic "bismi" as "ismi", AbdulBaset Mujawwad); 'bad' = anything else (extra words = leaked 1:2, ...)."""
    got, want = norm(raw).split(), EXPECTED.split()
    if got == want:
        return "ok"
    if len(got) == 4 and got[1:] == want[1:] and len(got[0]) == len(want[0]) and sum(a != b for a, b in zip(got[0], want[0])) <= 1:
        return "near"
    return "bad"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=str(Path(__file__).resolve().parent.parent / "public/audio/bismillah"))
    ap.add_argument("--model", default="small")
    ap.add_argument("--models-dir", default=str(Path.home() / ".local/share/cma-video/whisper-models"))
    args = ap.parse_args()
    d = Path(args.dir)
    clips = json.loads((d / "manifest.json").read_text())["clips"]
    model = WhisperModel(args.model, device="cpu", compute_type="int8", download_root=args.models_dir)
    bad = 0
    for rid in sorted(clips, key=int):
        segs, _ = model.transcribe(str(d / clips[rid]["file"]), language="ar", beam_size=5, temperature=0.0,
                                   condition_on_previous_text=False, vad_filter=False)
        raw = " ".join(s.text.strip() for s in segs)
        v = verdict(raw)
        bad += v == "bad"
        print(f"{ {'ok': 'OK  ', 'near': 'OK~ ', 'bad': 'FAIL'}[v] } {rid:>4}  {clips[rid]['durationMs']:>5} ms  {raw!r}")
    print(f"{len(clips) - bad}/{len(clips)} clips say only: {EXPECTED} (OK~ = first word misheard by one letter)")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
