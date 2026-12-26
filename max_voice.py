"""Voice replies for dsh-session-captain (MAX channel).

Synthesizes Russian text with the local Silero TTS model (female xenia by
default) and encodes it as OGG/Opus for MAX. If ffmpeg is unavailable the
48 kHz PCM16 WAV produced by Silero is returned as a fallback.

The text comes from index.js normalizeVoiceText(): digits are already words,
terms are already Russian phonetic spellings, and structure is preserved as
newlines (single newline = list item, blank line = paragraph). This helper
splits the text into sentences, synthesizes each sentence separately and puts
explicit silences between them, so punctuation pauses are audible and never
swallowed by the TTS. Silero v5 also supports SSML <break> inside <speak>, but
explicit PCM gaps are deterministic and need no XML escaping.

Usage:
  python max_voice.py --text-file <utf-8.txt> --out <reply.ogg> --model <model.pt>
                      [--wav <reply.wav>] [--speaker xenia] [--tempo 0.9]

Prints exactly one JSON line on stdout:
  {"ok": true, "path": "...", "wav": "...", "format": "ogg",
   "duration": 3.38, "natural_duration": 3.04, "tempo": 0.9, "segments": 1}

tempo is the playback speed factor: 1.0 = normal, 0.9 = slightly slower.
Silero has no speed argument, so the slowdown is done once by ffmpeg's atempo
filter, which changes duration without changing pitch.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
import traceback

import numpy as np

FEMALE_SPEAKERS = {"baya", "kseniya", "xenia"}
SAMPLE_RATE = 48000
# Explicit pauses (seconds at natural speed; atempo scales them together with
# speech, e.g. 0.9 makes them ~11% longer).
GAP_SENTENCE_SEC = 0.42   # between sentences of one list item
GAP_ITEM_SEC = 0.80       # between list items / lines of one paragraph
GAP_PARAGRAPH_SEC = 1.10  # between paragraphs
TAIL_PAD_SEC = 0.15       # appended after the last sentence
CHUNK_CHARS = 300         # max length of one sentence chunk fed to Silero


def split_long(sentence: str, limit: int = CHUNK_CHARS):
    """Split a very long sentence at commas/dashes, then words, under limit."""
    sentence = sentence.strip()
    if len(sentence) <= limit:
        return [sentence] if sentence else []
    pieces = re.split(r"(?<=[,—:])\s+", sentence)
    chunks, cur = [], ""
    for piece in pieces:
        if not cur:
            cur = piece
        elif len(cur) + 1 + len(piece) <= limit:
            cur += " " + piece
        else:
            chunks.append(cur)
            cur = piece
    if cur:
        chunks.append(cur)
    out = []
    for chunk in chunks:
        if len(chunk) <= limit:
            out.append(chunk)
            continue
        words, cur = chunk.split(), ""
        for word in words:
            if cur and len(cur) + 1 + len(word) > limit:
                out.append(cur)
                cur = word
            else:
                cur = (cur + " " + word).strip()
        if cur:
            out.append(cur)
    return [c for c in out if c]


def build_segments(text: str):
    """Return [(sentence_chunk, gap_after_seconds), ...] from structured text."""
    text = str(text or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    segments = []
    for pi, para in enumerate(paragraphs):
        items = [line.strip() for line in para.split("\n") if line.strip()]
        for ii, item in enumerate(items):
            sentences = []
            for part in re.split(r"(?<=[.!?…;])\s+", item):
                part = part.strip()
                if part:
                    sentences.extend(split_long(part))
            for si, sentence in enumerate(sentences):
                if si < len(sentences) - 1:
                    gap = GAP_SENTENCE_SEC
                elif ii < len(items) - 1:
                    gap = GAP_ITEM_SEC
                elif pi < len(paragraphs) - 1:
                    gap = GAP_PARAGRAPH_SEC
                else:
                    gap = TAIL_PAD_SEC
                segments.append((sentence, gap))
    return segments


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    try:
        import static_ffmpeg
        try:
            static_ffmpeg.add_paths()
        except Exception:
            pass
        exe = shutil.which("ffmpeg")
        if exe:
            return exe
        base = os.path.dirname(getattr(static_ffmpeg, "__file__", "") or "")
        for root, _dirs, files in os.walk(base):
            for name in ("ffmpeg.exe", "ffmpeg"):
                if name in files:
                    candidate = os.path.join(root, name)
                    if os.path.isfile(candidate):
                        return candidate
    except Exception:
        pass
    return ""


def atempo_chain(tempo: float) -> str:
    """ffmpeg atempo accepts 0.5..100 per filter; chain filters below 0.5."""
    parts = []
    remaining = tempo
    while remaining < 0.5 - 1e-9:
        parts.append("atempo=0.5")
        remaining /= 0.5
    parts.append("atempo=%.4f" % remaining)
    return ",".join(parts)


def encode_ogg(wav_path: str, out_path: str, tempo: float = 1.0) -> bool:
    """Encode WAV -> OGG/Opus via ffmpeg. Returns True when out_path exists."""
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        return False
    try:
        os.makedirs(os.path.dirname(os.path.abspath(out_path)) or ".", exist_ok=True)
        audio_filter = []
        if abs(tempo - 1.0) > 1e-6:
            audio_filter = ["-filter:a", atempo_chain(tempo)]
        proc = subprocess.run(
            [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", wav_path,
             "-vn"] + audio_filter +
            ["-c:a", "libopus", "-b:a", "48k", "-ar", "48000", "-ac", "1",
             "-application", "voip", out_path],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return proc.returncode == 0 and os.path.isfile(out_path) and os.path.getsize(out_path) > 0
    except Exception:
        return False


def trim_silence(arr, sr: int = SAMPLE_RATE, frame_ms: int = 20, thresh: float = 0.004, pad_sec: float = 0.04):
    """Trim leading/trailing near-silence so our explicit gaps are exact."""
    arr = np.asarray(arr, dtype="float32").reshape(-1)
    if arr.size == 0:
        return arr
    fl = int(sr * frame_ms / 1000)
    n = arr.size // fl
    if n == 0:
        return arr
    rms = np.sqrt(np.mean(arr[:n * fl].reshape(n, fl) ** 2, axis=1))
    voiced = np.where(rms >= thresh)[0]
    if voiced.size == 0:
        return arr
    first = max(0, int(voiced[0]) * fl - int(sr * pad_sec))
    last = min(arr.size, (int(voiced[-1]) + 1) * fl + int(sr * pad_sec))
    return arr[first:last]


def synth_segment(model, text: str, speaker: str, is_v5: bool) -> np.ndarray:
    kwargs = dict(text=text, speaker=speaker, sample_rate=SAMPLE_RATE, put_accent=True, put_yo=True)
    if is_v5:
        kwargs.update(put_stress_homo=True, put_yo_homo=True)
    audio = model.apply_tts(**kwargs)
    return audio.detach().cpu().numpy().reshape(-1).astype("float32")


def main() -> int:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

    ap = argparse.ArgumentParser()
    ap.add_argument("--text-file", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--wav", default="")
    ap.add_argument("--speaker", default="xenia")
    ap.add_argument("--tempo", default="0.9")
    args = ap.parse_args()

    try:
        with open(args.text_file, "r", encoding="utf-8") as fh:
            text = fh.read()
        segments = build_segments(text)
        if not segments:
            raise ValueError("empty text")
        if not os.path.isfile(args.model):
            raise FileNotFoundError("TTS model not found: " + args.model)

        speaker = str(args.speaker or "xenia").strip().lower()
        if speaker not in FEMALE_SPEAKERS:
            speaker = "xenia"
        try:
            tempo = float(args.tempo)
        except (TypeError, ValueError):
            tempo = 0.9
        if not (0.25 <= tempo <= 1.5):
            tempo = 0.9

        import soundfile as sf
        import torch

        try:
            torch.set_num_threads(max(1, min(4, os.cpu_count() or 2)))
        except Exception:
            pass

        started = time.time()
        model = torch.package.PackageImporter(args.model).load_pickle("tts_models", "model")
        model.to(torch.device("cpu"))
        available = [str(s).lower() for s in getattr(model, "speakers", [])]
        if available and speaker not in available:
            female_avail = [s for s in available if s in FEMALE_SPEAKERS]
            speaker = female_avail[0] if female_avail else speaker
        is_v5 = "v5" in os.path.basename(args.model).lower()

        parts = []
        for sentence, gap_after in segments:
            arr = synth_segment(model, sentence, speaker, is_v5)
            arr = trim_silence(arr)
            parts.append(arr)
            parts.append(np.zeros(int(SAMPLE_RATE * gap_after), dtype="float32"))
        total = np.concatenate(parts) if parts else np.zeros(0, dtype="float32")

        wav_path = args.wav or (os.path.splitext(args.out)[0] + ".wav")
        os.makedirs(os.path.dirname(os.path.abspath(wav_path)) or ".", exist_ok=True)
        sf.write(wav_path, total, SAMPLE_RATE, subtype="PCM_16")

        ogg_ok = encode_ogg(wav_path, args.out, tempo)
        path = args.out if ogg_ok else wav_path
        fmt = "ogg" if ogg_ok else "wav"
        natural_duration = round(len(total) / float(SAMPLE_RATE), 2)
        print(json.dumps({
            "ok": True, "path": path, "wav": wav_path, "format": fmt,
            "duration": round(natural_duration / (tempo if ogg_ok else 1.0), 2),
            "natural_duration": natural_duration, "tempo": tempo, "chars": len(text),
            "speaker": speaker, "segments": len(segments),
            "pauses": {"sentence": GAP_SENTENCE_SEC, "item": GAP_ITEM_SEC, "paragraph": GAP_PARAGRAPH_SEC},
            "load_and_synth_sec": round(time.time() - started, 1),
        }), flush=True)
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": (str(exc) + " | " + traceback.format_exc()[-600:])[:1200]}), flush=True)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
